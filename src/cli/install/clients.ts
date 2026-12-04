import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

export const CLIENT_IDS = ["claude-code", "claude-desktop", "cursor"] as const;
export type ClientId = (typeof CLIENT_IDS)[number];

export const CLIENT_LABELS: Readonly<Record<ClientId, string>> = {
  "claude-code": "Claude Code",
  "claude-desktop": "Claude Desktop",
  cursor: "Cursor",
};

export interface RunResult {
  readonly code: number;
  readonly output: string;
}

/** Everything that touches the machine. Tests give temporary folders and a fake runner. */
export interface InstallEnv {
  readonly platform: NodeJS.Platform;
  readonly home: string;
  readonly env: NodeJS.ProcessEnv;
  readonly run: (file: string, args: readonly string[]) => Promise<RunResult>;
}

function desktopBase({ platform, home, env }: InstallEnv): string {
  if (platform === "darwin") {
    return join(home, "Library", "Application Support");
  }
  if (platform === "win32") {
    return env.APPDATA ?? join(home, "AppData", "Roaming");
  }
  return env.XDG_CONFIG_HOME ?? join(home, ".config");
}

/** The JSON file of a client, or `undefined` for Claude Code. */
export function configPathOf(client: ClientId, install: InstallEnv): string | undefined {
  if (client === "cursor") {
    return join(install.home, ".cursor", "mcp.json");
  }
  return client === "claude-desktop"
    ? join(desktopBase(install), "Claude", "claude_desktop_config.json")
    : undefined;
}

async function hasClaudeCode(install: InstallEnv): Promise<boolean> {
  try {
    return (await install.run("claude", ["--version"])).code === 0;
  } catch {
    // The command is not on the PATH. Claude Code is not installed.
    return false;
  }
}

/** The clients that this machine has. A JSON client is found when its folder exists. */
export async function findClients(install: InstallEnv): Promise<ClientId[]> {
  const found = await Promise.all(
    CLIENT_IDS.map(async (client) => {
      if (client === "claude-code") {
        return (await hasClaudeCode(install)) ? client : undefined;
      }
      const path = configPathOf(client, install);
      return path !== undefined && existsSync(dirname(path)) ? client : undefined;
    }),
  );
  return found.filter((client): client is ClientId => client !== undefined);
}
