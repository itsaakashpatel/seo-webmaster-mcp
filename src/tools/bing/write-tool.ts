import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getErrorCode, getErrorMessage } from "../../core/errors.js";
import { fieldList } from "../../core/markdown.js";
import { okStructured, type ToolResult } from "../../core/responses.js";
import { redactSecret } from "../../core/secrets.js";
import { urlsOutsideSite } from "../../core/urls.js";
import { sanitizeValue, UNTRUSTED_NOTICE } from "../../core/untrusted.js";
import { BING_SETUP_GUIDE, isBingConfigured } from "../../providers/bing/auth.js";
import { sendBingWrite } from "../../providers/bing/writes.js";
import { withErrorBoundary } from "../shared.js";
import { formatValue } from "./render.js";
import type { ToolArgs } from "./read-tool.js";

export interface WriteRequest {
  readonly body: Record<string, unknown>;
  /** Shown when the tool changes existing values. */
  readonly before?: Record<string, unknown>;
  readonly after?: Record<string, unknown>;
}

/** One Bing write operation. */
export interface BingWriteTool {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  /** `change` can remove content from results, change access, or change configuration. */
  readonly kind: "add" | "change";
  readonly method: string;
  readonly inputs: z.ZodRawShape;
  readonly idempotent?: boolean;
  /** Throws when the inputs are not safe. Runs before any request. */
  readonly check?: (args: ToolArgs) => void;
  /** Builds the request. The default sends the inputs under their own names. */
  readonly prepare?: (args: ToolArgs) => WriteRequest | Promise<WriteRequest>;
}

const SITE_BOUND_INPUTS = [
  "url",
  "urls",
  "pageUrl",
  "feedUrl",
  "sourceUrl",
  "delegatedUrl",
  "searchUrl",
  "deepLinkUrl",
  "algoUrl",
  "deepLink",
];
const SECRET_INPUTS = ["authenticationCode"];
const CONFIRMATIONS = ["confirmSiteUrl", "confirmFullSiteRemoval"];
const UNKNOWN_RESULT =
  "The result of this write is unknown. Read the current state before you send it again.";

const OUTPUT_SCHEMA = {
  operation: z.string(),
  siteUrl: z.string(),
  sent: z.record(z.string(), z.unknown()),
  before: z.record(z.string(), z.unknown()).nullable(),
  after: z.record(z.string(), z.unknown()).nullable(),
};

function checkInputs(tool: BingWriteTool, args: ToolArgs): void {
  if (tool.kind === "change" && args.confirmSiteUrl !== args.siteUrl) {
    throw new Error("confirmSiteUrl must be equal to siteUrl.");
  }
  const urls = SITE_BOUND_INPUTS.flatMap((key) => args[key] ?? []).map(String);
  const outside = urlsOutsideSite(urls, String(args.siteUrl));
  if (outside.length > 0) {
    throw new Error(`These URLs do not belong to the site: ${outside.slice(0, 3).join(", ")}.`);
  }
  tool.check?.(args);
}

function visibleInputs(args: ToolArgs): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(args).filter(
      ([key]) => !SECRET_INPUTS.includes(key) && !CONFIRMATIONS.includes(key),
    ),
  );
}

function defaultRequest(args: ToolArgs): WriteRequest {
  const body = Object.entries(args).filter(([key]) => !CONFIRMATIONS.includes(key));
  return { body: Object.fromEntries(body) };
}

/** Removes secret inputs from an error, and says when Bing may have applied the write. */
function toSendError(error: unknown, args: ToolArgs): Error {
  const message = SECRET_INPUTS.reduce((text, key) => {
    const secret = args[key];
    return typeof secret === "string" ? redactSecret(text, secret) : text;
  }, getErrorMessage(error));
  // An HTTP status means that Bing answered. Without one, the request may have arrived.
  const note = getErrorCode(error) === undefined ? `\n\n${UNKNOWN_RESULT}` : "";
  return new Error(`${message}${note}`);
}

async function runWriteTool(tool: BingWriteTool, args: ToolArgs): Promise<ToolResult> {
  if (!isBingConfigured()) {
    throw new Error(BING_SETUP_GUIDE);
  }
  checkInputs(tool, args);
  const { body, before = null, after = null } = await (tool.prepare ?? defaultRequest)(args);
  try {
    await sendBingWrite(tool.method, body);
  } catch (err: unknown) {
    throw toSendError(err, args);
  }
  const sent = sanitizeValue(visibleInputs(args)) as Record<string, unknown>;
  const text = [
    UNTRUSTED_NOTICE,
    `\n### ${tool.title}`,
    "Bing accepted the request. This does not show that Bing applied it.",
    ...fieldList(Object.entries(sent).map(([key, value]) => [key, formatValue(value)])),
    ...(before
      ? [`- **before:** ${formatValue(before)}`, `- **after:** ${formatValue(after)}`]
      : []),
  ].join("\n");
  const siteUrl = String(args.siteUrl);
  return okStructured(text, { operation: tool.method, siteUrl, sent, before, after });
}

export function registerBingWriteTool(server: McpServer, tool: BingWriteTool): void {
  const inputSchema: z.ZodRawShape =
    tool.kind === "change"
      ? {
          ...tool.inputs,
          confirmSiteUrl: z.string().describe("Repeat siteUrl exactly to confirm this change"),
        }
      : tool.inputs;
  server.registerTool(
    tool.name,
    {
      title: tool.title,
      description: tool.description,
      inputSchema,
      outputSchema: OUTPUT_SCHEMA,
      annotations: {
        readOnlyHint: false,
        destructiveHint: tool.kind === "change",
        idempotentHint: tool.idempotent ?? false,
        openWorldHint: true,
      },
    },
    withErrorBoundary(`Error in ${tool.name}`, (args: ToolArgs) => runWriteTool(tool, args)),
  );
}
