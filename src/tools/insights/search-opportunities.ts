import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { findOpportunities, OPPORTUNITY_TYPES } from "../../core/insights/opportunities.js";
import { toPage } from "../../core/paging.js";
import type { InsightDimension } from "../../providers/insights/source.js";
import { resolveStatus } from "./report.js";
import {
  ENGINE_INPUTS,
  LIMIT_INPUT,
  OFFSET_INPUT,
  registerEngineInsightTool,
  sourceWarnings,
  type EngineInsightArgs,
} from "./shared.js";

type Args = EngineInsightArgs & {
  readonly type: "all" | (typeof OPPORTUNITY_TYPES)[number];
  readonly dimension: InsightDimension;
  readonly minImpressions: number;
  readonly limit: number;
  readonly offset: number;
};

export function registerSearchOpportunitiesTool(server: McpServer): void {
  registerEngineInsightTool<Args>(server, {
    name: "find_search_opportunities",
    title: "Search Opportunities",
    description:
      "Find results to improve in the current period: page-one results with a low CTR, and results at positions 11 to 20. The order sets review priority and is not a traffic forecast.",
    errorPrefix: "Error finding search opportunities",
    inputs: {
      ...ENGINE_INPUTS,
      type: z.enum(["all", ...OPPORTUNITY_TYPES]).default("all"),
      dimension: z.enum(["query", "page"]).default("query"),
      minImpressions: z.number().int().min(0).default(100),
      limit: LIMIT_INPUT,
      offset: OFFSET_INPUT,
    },
    build: async ({ source, periods }, args) => {
      const rows = await source.rows(args.dimension, periods);
      const found = findOpportunities(rows.current, args.minImpressions).filter(
        (item) => args.type === "all" || item.type === args.type,
      );
      return {
        status: resolveStatus({ capped: rows.capped, partial: rows.skipped > 0 }),
        warnings: sourceWarnings([rows]),
        lists: { opportunities: toPage(found, args) },
      };
    },
  });
}
