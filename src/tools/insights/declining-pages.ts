import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { compareRows, findDeclines, type ChangedRow } from "../../core/insights/compare.js";
import { toPage } from "../../core/paging.js";
import { resolveStatus } from "./report.js";
import {
  ENGINE_INPUTS,
  LIMIT_INPUT,
  OFFSET_INPUT,
  registerEngineInsightTool,
  sourceWarnings,
  type EngineInsightArgs,
  type InsightContext,
} from "./shared.js";

type Args = EngineInsightArgs & { readonly limit: number; readonly offset: number };

const PAGES_WITH_QUERIES = 10;
const QUERIES_PER_PAGE = 5;
const PARALLEL_REQUESTS = 5;

async function lostQueries({ source, periods }: InsightContext, page: string): Promise<object[]> {
  const rows = await source.pageQueries(page, periods);
  return compareRows(rows.current, rows.previous, periods.weeks)
    .changed.filter((row) => row.change.clicks < 0)
    .toSorted((a, b) => a.change.clicks - b.change.clicks)
    .slice(0, QUERIES_PER_PAGE)
    .map((row) => ({ query: row.key, lostClicks: -row.change.clicks }));
}

interface Enriched {
  readonly rows: readonly object[];
  readonly failures: number;
}

/** Adds the queries to each page, with a bounded number of requests at the same time. */
async function addQueries(
  context: InsightContext,
  pages: readonly ChangedRow[],
): Promise<Enriched> {
  const rows: object[] = [];
  let failures = 0;
  for (let start = 0; start < pages.length; start += PARALLEL_REQUESTS) {
    const batch = pages.slice(start, start + PARALLEL_REQUESTS);
    // oxlint-disable-next-line no-await-in-loop -- batches run in sequence to cap concurrency.
    const results = await Promise.allSettled(batch.map((page) => lostQueries(context, page.key)));
    failures += results.filter((result) => result.status === "rejected").length;
    rows.push(
      ...batch.map((page, index) => {
        const result = results[index];
        return { ...page, queries: result?.status === "fulfilled" ? result.value : null };
      }),
    );
  }
  return { rows, failures };
}

export function registerDecliningPagesTool(server: McpServer): void {
  registerEngineInsightTool<Args>(server, {
    name: "find_declining_pages",
    title: "Declining Pages",
    description:
      "Find pages that lost clicks between two periods, and pages that disappeared. Shows the queries that lost clicks for the first 10 declining pages.",
    errorPrefix: "Error finding declining pages",
    inputs: { ...ENGINE_INPUTS, limit: LIMIT_INPUT, offset: OFFSET_INPUT },
    build: async (context, args) => {
      const rows = await context.source.rows("page", context.periods);
      const comparison = compareRows(rows.current, rows.previous, context.periods.weeks);
      const { declined, lost } = findDeclines(comparison);
      const page = toPage(declined, args);
      const first = await addQueries(context, page.items.slice(0, PAGES_WITH_QUERIES));
      const failed =
        first.failures > 0 ? [`The queries of ${first.failures} pages could not be read.`] : [];
      return {
        status: resolveStatus({
          capped: rows.capped,
          partial: rows.skipped > 0 || first.failures > 0,
        }),
        warnings: [...sourceWarnings([rows]), ...failed],
        lists: {
          declined: { ...page, items: [...first.rows, ...page.items.slice(PAGES_WITH_QUERIES)] },
          lost: toPage(lost, args),
        },
      };
    },
  });
}
