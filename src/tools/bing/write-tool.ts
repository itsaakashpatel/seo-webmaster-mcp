import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { prependNotice, requireApproval, type ApprovalRequest } from "../../approvals/gate.js";
import { siteOfSiteUrl, visibleFields } from "../../approvals/format.js";
import { groupOf, toolMeta } from "../../approvals/groups.js";
import { getErrorCode, getErrorMessage } from "../../core/errors.js";
import { fieldList } from "../../core/markdown.js";
import { okStructured, type ToolResult } from "../../core/responses.js";
import { redactSecret } from "../../core/secrets.js";
import { urlsOutsideSite } from "../../core/urls.js";
import { sanitizeValue, UNTRUSTED_NOTICE } from "../../core/untrusted.js";
import { BING_SETUP_GUIDE, isBingConfigured } from "../../providers/bing/auth.js";
import { sendBingWrite } from "../../providers/bing/writes.js";
import { withErrorBoundary, type ToolExtra } from "../shared.js";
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

function approvalRequest(
  tool: BingWriteTool,
  args: ToolArgs,
  request: WriteRequest,
  signal: AbortSignal,
): ApprovalRequest {
  const site = siteOfSiteUrl(String(args.siteUrl));
  return {
    tool: tool.name,
    group: groupOf(tool.name),
    siteLabel: site.label,
    sessionKey: site.sessionKey,
    fields: visibleFields(args),
    before: request.before,
    after: request.after,
    signal,
  };
}

async function runWriteTool(
  server: McpServer,
  tool: BingWriteTool,
  args: ToolArgs,
  signal: AbortSignal,
): Promise<ToolResult> {
  if (!isBingConfigured()) {
    throw new Error(BING_SETUP_GUIDE);
  }
  // Order: input checks, reads that the write needs, the approval, and then the request.
  checkInputs(tool, args);
  const request = await (tool.prepare ?? defaultRequest)(args);
  const outcome = await requireApproval(server, approvalRequest(tool, args, request, signal));
  const { body, before = null, after = null } = request;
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
  const result = okStructured(text, { operation: tool.method, siteUrl, sent, before, after });
  return prependNotice(result, outcome);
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
      _meta: toolMeta(tool.name),
      annotations: {
        readOnlyHint: false,
        destructiveHint: tool.kind === "change",
        idempotentHint: tool.idempotent ?? false,
        openWorldHint: true,
      },
    },
    withErrorBoundary(`Error in ${tool.name}`, (args: ToolArgs, extra: ToolExtra) =>
      runWriteTool(server, tool, args, extra.signal),
    ),
  );
}
