import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { asRecordArray, isRecord } from "../../core/guards.js";
import { okStructured, type ToolResult } from "../../core/responses.js";
import type { ToolArea } from "../../core/toolsets.js";
import { sanitizeValue, type SanitizeOptions } from "../../core/untrusted.js";
import { validateDateRange } from "../../core/validation.js";
import { readBingOperation, type BingOperation } from "../../providers/bing/operations.js";
import { READ_ONLY, withErrorBoundary } from "../shared.js";
import { renderList, renderRecord, renderResultPage, type ListData } from "./render.js";

export type ToolArgs = Readonly<Record<string, unknown>>;

/** One Bing read operation. The table entry is the whole tool. */
export interface BingReadTool {
  readonly name: string;
  readonly area: ToolArea;
  readonly title: string;
  readonly description: string;
  readonly method: string;
  readonly inputs: z.ZodRawShape;
  /**
   * `list` tools get `limit` and `offset`. `resultPage` tools return the rows of one page that
   * Bing makes. A `record` tool returns one object.
   */
  readonly output: "list" | "resultPage" | "record";
  /** Input names that Bing receives under another name. */
  readonly rename?: Readonly<Record<string, string>>;
  /** Builds the JSON body of a method that reads with `POST`. */
  readonly toBody?: (args: ToolArgs) => Record<string, unknown>;
  readonly sanitize?: SanitizeOptions;
}

const DEFAULT_LIMIT = 50;

const PAGING_INPUTS = {
  limit: z.number().int().min(1).max(500).default(DEFAULT_LIMIT).describe("Rows to return"),
  offset: z.number().int().min(0).default(0).describe("Rows to skip"),
};

const rowSchema = z.record(z.string(), z.unknown());

const OUTPUT_SCHEMAS = {
  list: {
    items: z.array(rowSchema),
    total: z.number(),
    offset: z.number(),
    nextOffset: z.number().nullable(),
  },
  resultPage: { items: z.array(rowSchema), resultPage: z.number() },
  record: { result: rowSchema.nullable() },
};

function toOperation(tool: BingReadTool, args: ToolArgs): BingOperation {
  const { method, toBody, rename = {} } = tool;
  if (toBody) {
    return { method, body: toBody(args) };
  }
  const params = Object.entries(args)
    .filter(([key]) => !(key in PAGING_INPUTS))
    .map(([key, value]) => [rename[key] ?? key, String(value)]);
  return { method, params: Object.fromEntries(params) };
}

function toPage(rows: readonly Record<string, unknown>[], args: ToolArgs): ListData {
  const offset = Number(args.offset);
  const items = rows.slice(offset, offset + Number(args.limit));
  const end = offset + items.length;
  return { items, total: rows.length, offset, nextOffset: end < rows.length ? end : null };
}

function toResultPage(tool: BingReadTool, data: unknown, args: ToolArgs): ToolResult {
  const items = asRecordArray(sanitizeValue(data, tool.sanitize));
  const resultPage = Number(args.resultPage);
  return okStructured(renderResultPage(tool.title, items, resultPage), { items, resultPage });
}

async function runReadTool(tool: BingReadTool, args: ToolArgs): Promise<ToolResult> {
  if (typeof args.startDate === "string" && typeof args.endDate === "string") {
    validateDateRange(args.startDate, args.endDate);
  }
  const data = await readBingOperation(toOperation(tool, args));
  if (tool.output === "list") {
    // Only the returned page is cleaned, so a long history costs little.
    const page = toPage(asRecordArray(data), args);
    const items = asRecordArray(sanitizeValue(page.items, tool.sanitize));
    return okStructured(renderList(tool.title, { ...page, items }), { ...page, items });
  }
  if (tool.output === "resultPage") {
    return toResultPage(tool, data, args);
  }
  const clean = sanitizeValue(data, tool.sanitize);
  const result = isRecord(clean) ? clean : null;
  return okStructured(renderRecord(tool.title, result), { result });
}

export function registerBingReadTool(server: McpServer, tool: BingReadTool): void {
  server.registerTool(
    tool.name,
    {
      title: tool.title,
      description: tool.description,
      inputSchema: tool.output === "list" ? { ...tool.inputs, ...PAGING_INPUTS } : tool.inputs,
      outputSchema: OUTPUT_SCHEMAS[tool.output],
      annotations: READ_ONLY,
    },
    withErrorBoundary(`Error in ${tool.name}`, (args: ToolArgs) => runReadTool(tool, args)),
  );
}
