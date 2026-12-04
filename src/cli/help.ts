import { SERVER_NAME, SERVER_VERSION } from "../core/constants.js";

const COMMAND_LINES = [
  ["serve", "Start the MCP server. This is the default when stdin is not a terminal."],
  ["setup", "Set up Google, Bing, IndexNow and the approval choices."],
  ["status", "Show the engines, the approval choices and the configuration file path."],
  ["install", "Add this server to Claude Code, Claude Desktop or Cursor."],
] as const;

const OPTION_LINES = [
  ["-h, --help", "Show this help text."],
  ["-v, --version", "Show the version."],
] as const;

function lines(rows: ReadonlyArray<readonly [string, string]>): string[] {
  return rows.map(([name, text]) => `  ${name.padEnd(16)}${text}`);
}

/** The help text. It points to `setup` when no engine has a key. */
export function renderHelp(anyEngineConfigured: boolean): string {
  return [
    `${SERVER_NAME} ${SERVER_VERSION}`,
    "",
    `Usage: ${SERVER_NAME} [command]`,
    "",
    "Commands:",
    ...lines(COMMAND_LINES),
    "",
    "Options:",
    ...lines(OPTION_LINES),
    ...(anyEngineConfigured ? [] : ["", `Run ${SERVER_NAME} setup to start.`]),
  ].join("\n");
}
