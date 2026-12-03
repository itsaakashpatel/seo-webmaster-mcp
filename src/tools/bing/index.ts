import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { CRAWL_AND_URL_READ_TOOLS } from "./catalog-crawl.js";
import { SETTINGS_READ_TOOLS } from "./catalog-settings.js";
import { SITE_READ_TOOLS } from "./catalog-site.js";
import { TRAFFIC_READ_TOOLS } from "./catalog-traffic.js";
import { registerBingReadTool, type BingReadTool } from "./read-tool.js";
import { registerBingWriteTool, type BingWriteTool } from "./write-tool.js";
import { SETTINGS_WRITE_TOOLS } from "./writes-settings.js";
import { SITE_WRITE_TOOLS } from "./writes-sites.js";

export const BING_READ_TOOLS: readonly BingReadTool[] = [
  ...SITE_READ_TOOLS,
  ...TRAFFIC_READ_TOOLS,
  ...CRAWL_AND_URL_READ_TOOLS,
  ...SETTINGS_READ_TOOLS,
];

export const BING_WRITE_TOOLS: readonly BingWriteTool[] = [
  ...SITE_WRITE_TOOLS,
  ...SETTINGS_WRITE_TOOLS,
];

export function registerBingTools(server: McpServer): void {
  for (const tool of BING_READ_TOOLS) {
    registerBingReadTool(server, tool);
  }
  for (const tool of BING_WRITE_TOOLS) {
    registerBingWriteTool(server, tool);
  }
}
