import { homedir } from "node:os";
import { join } from "node:path";

export const CONFIG_DIR_NAME = "seo-webmaster-mcp";
export const CONFIG_FILE_NAME = "config.json";

export interface PathContext {
  readonly env: NodeJS.ProcessEnv;
  readonly platform: NodeJS.Platform;
  readonly home: string;
}

export function currentPathContext(): PathContext {
  return { env: process.env, platform: process.platform, home: homedir() };
}

/** The folder of the configuration file. Windows uses `%APPDATA%`, other systems use XDG rules. */
export function configDirPath(context: PathContext = currentPathContext()): string {
  const { env, platform, home } = context;
  // `||`, not `??`: a client can pass an empty string for an unset variable.
  if (platform === "win32") {
    return join(env.APPDATA || join(home, "AppData", "Roaming"), CONFIG_DIR_NAME);
  }
  return join(env.XDG_CONFIG_HOME || join(home, ".config"), CONFIG_DIR_NAME);
}

export function configFilePath(context?: PathContext): string {
  return join(configDirPath(context), CONFIG_FILE_NAME);
}
