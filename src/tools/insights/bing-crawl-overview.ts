import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { asRecordArray } from "../../core/guards.js";
import { groupIssues, newestDay, oldestDay, summarizeCrawl } from "../../core/insights/crawl.js";
import { dailyPeriods } from "../../core/insights/periods.js";
import { toPage } from "../../core/paging.js";
import type { ToolResult } from "../../core/responses.js";
import { readBingOperation } from "../../providers/bing/operations.js";
import { READ_ONLY, withErrorBoundary } from "../shared.js";
import { INSIGHT_OUTPUT, toInsightResult } from "./report.js";
import { DAYS_INPUT, LIMIT_INPUT, OFFSET_INPUT, SITE_INPUT } from "./shared.js";

interface Args {
  readonly siteUrl: string;
  readonly days: number;
  readonly limit: number;
  readonly offset: number;
}

async function readList(method: string, siteUrl: string): Promise<Record<string, unknown>[]> {
  return asRecordArray(await readBingOperation({ method, params: { siteUrl } }));
}

async function buildOverview(args: Args): Promise<ToolResult> {
  const { siteUrl, days } = args;
  const [stats, issues] = await Promise.all([
    readList("GetCrawlStats", siteUrl),
    readList("GetCrawlIssues", siteUrl),
  ]);
  const newest = newestDay(stats);
  const periods = newest ? dailyPeriods(newest, days) : undefined;
  const covered = periods && (oldestDay(stats) ?? "") <= periods.previous.startDate;
  return toInsightResult({
    title: "Bing Crawl Overview",
    engine: "bing",
    siteUrl,
    status: covered ? "complete" : "insufficient",
    periods: covered
      ? [
          { name: "current", ...periods.current },
          { name: "previous", ...periods.previous },
        ]
      : [],
    warnings: covered ? [] : ["The crawl data does not cover both periods."],
    verify: [`Open Bing Webmaster Tools > Site Explorer and Crawl Information for ${siteUrl}.`],
    summary: covered ? summarizeCrawl(stats, periods) : undefined,
    lists: covered ? { currentIssues: toPage(groupIssues(issues), args) } : {},
  });
}

export function registerBingCrawlOverviewTool(server: McpServer): void {
  server.registerTool(
    "bing_get_crawl_overview",
    {
      title: "Bing Crawl Overview",
      description:
        "Compare Bing crawl results between two periods and group the current crawl issues by type. Bing only. For raw rows use bing_get_crawl_stats or bing_get_crawl_issues.",
      inputSchema: { ...SITE_INPUT, days: DAYS_INPUT, limit: LIMIT_INPUT, offset: OFFSET_INPUT },
      outputSchema: INSIGHT_OUTPUT,
      annotations: READ_ONLY,
    },
    withErrorBoundary("Error building crawl overview", buildOverview),
  );
}
