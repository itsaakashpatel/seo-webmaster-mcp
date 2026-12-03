import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { isToolEnabled, type ToolConfig } from "../../core/toolsets.js";
import { CRAWL_AND_URL_READ_TOOLS } from "./catalog-crawl.js";
import { SETTINGS_READ_TOOLS } from "./catalog-settings.js";
import { SITE_READ_TOOLS } from "./catalog-site.js";
import { TRAFFIC_READ_TOOLS } from "./catalog-traffic.js";
import { registerBingReadTool, type BingReadTool } from "./read-tool.js";

export const BING_READ_TOOLS: readonly BingReadTool[] = [
  ...SITE_READ_TOOLS,
  ...TRAFFIC_READ_TOOLS,
  ...CRAWL_AND_URL_READ_TOOLS,
  ...SETTINGS_READ_TOOLS,
];

export function registerBingTools(server: McpServer, config: ToolConfig): void {
  const enabled = BING_READ_TOOLS.filter((tool) => isToolEnabled(config, tool.area, "read"));
  for (const tool of enabled) {
    registerBingReadTool(server, tool);
  }
}
