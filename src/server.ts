import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig } from "./config/index.js";
import { SERVER_NAME, SERVER_VERSION } from "./core/constants.js";
import { registerAllTools } from "./tools/index.js";

/** Starts the MCP server on stdio. The server reads the configuration file only here. */
export async function startServer(): Promise<void> {
  loadConfig();
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });
  registerAllTools(server);
  await server.connect(new StdioServerTransport());
  // stdout carries the MCP protocol, so log to stderr.
  console.error("SEO & Webmaster MCP server running on stdio");
}
