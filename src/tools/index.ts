import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { isBingConfigured } from "../providers/bing/auth.js";
import { registerBingTools } from "./bing/index.js";
import { registerEngineStatusTool } from "./engine-status.js";
import { registerGetSitemapTool } from "./get-sitemap.js";
import { registerBingCrawlOverviewTool } from "./insights/bing-crawl-overview.js";
import { registerBingLinkEvidenceTool } from "./insights/bing-link-evidence.js";
import { registerDecliningPagesTool } from "./insights/declining-pages.js";
import { registerPerformanceOverviewTool } from "./insights/performance-overview.js";
import { registerSearchOpportunitiesTool } from "./insights/search-opportunities.js";
import { registerInspectUrlTool } from "./inspect-url.js";
import { registerListSitemapsTool } from "./list-sitemaps.js";
import { registerListSitesTool } from "./list-sites.js";
import { registerSearchAnalyticsTool } from "./search-analytics.js";
import { registerSubmitGoogleUrlsTool } from "./submit-google.js";
import { registerSubmitUrlsTool } from "./submit-urls.js";

/** These tools are always listed. A Bing tool without a key reports the missing key. */
const TOOL_REGISTRARS: ReadonlyArray<(server: McpServer) => void> = [
  registerEngineStatusTool,
  registerListSitesTool,
  registerSearchAnalyticsTool,
  registerInspectUrlTool,
  registerListSitemapsTool,
  registerGetSitemapTool,
  registerSubmitUrlsTool,
  registerSubmitGoogleUrlsTool,
  registerPerformanceOverviewTool,
  registerSearchOpportunitiesTool,
  registerDecliningPagesTool,
  registerBingCrawlOverviewTool,
  registerBingLinkEvidenceTool,
];

/**
 * Registers 13 tools. It adds the 61 Bing operation tools only when Bing has a key. The list
 * does not change while the server runs.
 */
export function registerAllTools(server: McpServer): void {
  for (const register of TOOL_REGISTRARS) {
    register(server);
  }
  if (isBingConfigured()) {
    registerBingTools(server);
  }
}
