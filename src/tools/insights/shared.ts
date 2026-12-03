import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { ComparedRows, PeriodPair } from "../../core/insights/types.js";
import type { ToolResult } from "../../core/responses.js";
import { QUERY_ENGINES, type QueryEngineType } from "../../core/types.js";
import { createInsightSource, defaultEngine } from "../../providers/insights/index.js";
import type { InsightSource } from "../../providers/insights/source.js";
import { READ_ONLY, siteUrlSchema, withErrorBoundary } from "../shared.js";
import { INSIGHT_OUTPUT, toInsightResult, type InsightReport } from "./report.js";

export const SITE_INPUT = { siteUrl: siteUrlSchema };

export const DAYS_INPUT = z
  .number()
  .int()
  .min(7)
  .max(84)
  .default(28)
  .describe("Length of each period in days. Bing rounds down to full weeks.");

export const LIMIT_INPUT = z.number().int().min(1).max(100).default(20).describe("Rows per list");
export const OFFSET_INPUT = z.number().int().min(0).default(0).describe("Rows to skip");

export const ENGINE_INPUTS = {
  ...SITE_INPUT,
  engine: z
    .enum(QUERY_ENGINES)
    .optional()
    .describe("'google' or 'bing'. Default: google, or bing if only Bing is configured."),
  days: DAYS_INPUT,
};

export interface InsightContext {
  readonly engine: QueryEngineType;
  readonly siteUrl: string;
  readonly source: InsightSource;
  readonly periods: PeriodPair;
}

const VERIFY_PAGES: Readonly<Record<QueryEngineType, string>> = {
  google: "Search Console > Performance > Search results, search type Web",
  bing: "Bing Webmaster Tools > Search Performance",
};

type Findings = Pick<InsightReport, "status" | "lists" | "summary" | "warnings">;

/** The report fields that all engine insight tools share. */
function toReport(title: string, context: InsightContext, findings: Findings): InsightReport {
  const { engine, siteUrl, periods } = context;
  const named = (["current", "previous"] as const).map((name) => ({ name, ...periods[name] }));
  return {
    ...findings,
    title,
    engine,
    siteUrl,
    periods: named,
    verify: [
      `Open ${VERIFY_PAGES[engine]} for ${siteUrl}.`,
      ...named.map((p) => `Set the dates ${p.startDate} to ${p.endDate} and compare.`),
    ],
  };
}

/** The warnings that follow from the rows that a source returned. */
export function sourceWarnings(rows: readonly ComparedRows[]): string[] {
  const skipped = rows.reduce((sum, entry) => sum + entry.skipped, 0);
  const rules: ReadonlyArray<readonly [boolean, string]> = [
    [skipped > 0, `${skipped} source rows had no key or date and were skipped.`],
    [
      rows.some((entry) => entry.capped),
      "The engine returned its maximum number of rows. Lost and new rows can be outside the limit.",
    ],
  ];
  return rules.filter(([applies]) => applies).map(([, warning]) => warning);
}

export interface EngineInsightArgs {
  readonly siteUrl: string;
  readonly engine?: QueryEngineType;
  readonly days: number;
}

export interface EngineInsightTool<Args> {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly errorPrefix: string;
  readonly inputs: z.ZodRawShape;
  readonly build: (context: InsightContext, args: Args) => Promise<Findings>;
}

function insufficientReport(title: string, engine: string, siteUrl: string): InsightReport {
  return {
    title,
    engine,
    siteUrl,
    periods: [],
    status: "insufficient",
    warnings: ["The data does not cover both periods. Use a smaller value of days."],
    verify: [],
    lists: {},
  };
}

async function runInsight<Args extends EngineInsightArgs>(
  tool: EngineInsightTool<Args>,
  args: Args,
): Promise<ToolResult> {
  const engine = args.engine ?? defaultEngine();
  const siteUrl = args.siteUrl;
  const source = createInsightSource(engine, siteUrl);
  const periods = await source.periods(args.days);
  if (!periods) {
    return toInsightResult(insufficientReport(tool.title, engine, siteUrl));
  }
  const context = { engine, siteUrl, source, periods };
  return toInsightResult(toReport(tool.title, context, await tool.build(context, args)));
}

export function registerEngineInsightTool<Args extends EngineInsightArgs>(
  server: McpServer,
  tool: EngineInsightTool<Args>,
): void {
  const { name, title, description, inputs, errorPrefix } = tool;
  server.registerTool(
    name,
    {
      title,
      description,
      inputSchema: inputs,
      outputSchema: INSIGHT_OUTPUT,
      annotations: READ_ONLY,
    },
    // The SDK validated the arguments against `inputs`, which `Args` describes.
    withErrorBoundary(errorPrefix, (args: unknown) => runInsight(tool, args as Args)),
  );
}
