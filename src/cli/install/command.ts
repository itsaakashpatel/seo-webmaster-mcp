import { realpathSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";

export const PACKAGE_NAME = "@itsaakashpatel/seo-webmaster-mcp";
export const SERVER_ENTRY_NAME = "seo-webmaster";

export interface ServerCommand {
  readonly command: string;
  readonly args: readonly string[];
}

export interface CommandContext {
  readonly scriptPath: string | undefined;
  readonly execPath: string;
  readonly platform: NodeJS.Platform;
  readonly env: NodeJS.ProcessEnv;
}

const NPX_FORM: ServerCommand = { command: "npx", args: ["-y", PACKAGE_NAME] };

function inNpxCache(path: string | undefined): boolean {
  return path !== undefined && path.split(/[\\/]/).includes("_npx");
}

/** True when npx started the CLI. The script path then points into the cache of npx. */
export function startedByNpx(context: CommandContext): boolean {
  return inNpxCache(context.scriptPath) || Boolean(context.env.npm_execpath);
}

function resolveScript(path: string): string {
  const absolute = isAbsolute(path) ? path : resolve(path);
  try {
    return realpathSync(absolute);
  } catch {
    // The path cannot be resolved. The absolute form is still a stable path.
    return absolute;
  }
}

/**
 * The command that a client runs. It is `npx -y <package>` when npx started the CLI. Otherwise
 * it is the absolute path of the installed command. It is never a path in the npx cache.
 */
export function resolveServerCommand(context: CommandContext): ServerCommand {
  const { scriptPath, execPath, platform } = context;
  if (!scriptPath || startedByNpx(context)) {
    return NPX_FORM;
  }
  const script = resolveScript(scriptPath);
  if (inNpxCache(script)) {
    return NPX_FORM;
  }
  // Windows cannot run a script file directly, so it runs the script with Node.
  return platform === "win32"
    ? { command: execPath, args: [script] }
    : { command: script, args: [] };
}

/** The line that a user can read in the confirmation. */
export function describeCommand({ command, args }: ServerCommand): string {
  return [command, ...args].join(" ");
}
