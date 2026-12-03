import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { compareRows, toChange } from "../../core/insights/compare.js";
import type { ComparedRows } from "../../core/insights/types.js";
import { toPage } from "../../core/paging.js";
import type { InsightDimension } from "../../providers/insights/source.js";
import { resolveStatus } from "./report.js";
import {
  ENGINE_INPUTS,
  LIMIT_INPUT,
  registerEngineInsightTool,
  sourceWarnings,
  type EngineInsightArgs,
} from "./shared.js";

type Args = EngineInsightArgs & { readonly limit: number };

function listsFor(
  label: InsightDimension,
  rows: ComparedRows,
  weeks: number | null,
  limit: number,
) {
  const { changed, lost, added } = compareRows(rows.current, rows.previous, weeks);
  const paging = { limit, offset: 0 };
  return {
    [`${label}.changed`]: toPage(changed, paging),
    [`${label}.lost`]: toPage(lost, paging),
    [`${label}.new`]: toPage(added, paging),
  };
}

export function registerPerformanceOverviewTool(server: McpServer): void {
  registerEngineInsightTool<Args>(server, {
    name: "get_performance_overview",
    title: "Performance Overview",
    description:
      "Compare the current period with the previous one: totals, and the queries and pages that changed, disappeared or appeared. For the rows of one period use search_analytics.",
    errorPrefix: "Error building performance overview",
    inputs: { ...ENGINE_INPUTS, limit: LIMIT_INPUT },
    build: async ({ source, periods }, { limit }) => {
      const [totals, queries, pages] = await Promise.all([
        source.totals(periods),
        source.rows("query", periods),
        source.rows("page", periods),
      ]);
      const capped = queries.capped || pages.capped;
      return {
        status: resolveStatus({ capped, partial: queries.skipped + pages.skipped > 0 }),
        warnings: sourceWarnings([queries, pages]),
        summary: { ...totals, change: toChange(totals.current, totals.previous, true) },
        lists: {
          ...listsFor("query", queries, periods.weeks, limit),
          ...listsFor("page", pages, periods.weeks, limit),
        },
      };
    },
  });
}
