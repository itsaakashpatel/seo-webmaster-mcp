import {
  readConfigFile,
  type ApprovalChoice,
  type ConfigFile,
  type ConfigurableGroup,
} from "./file.js";
import { configFilePath } from "./paths.js";

/** The settings that can come from an environment variable or from the file. */
export type SettingName =
  | "bingApiKey"
  | "googleKeyFile"
  | "googleServiceAccountKey"
  | "indexNowKey"
  | "indexNowKeyLocation";

interface SettingSpec {
  /** Environment variable names. The first one with a value wins. */
  readonly env: readonly string[];
  readonly fromFile: (file: ConfigFile) => string | undefined;
}

const SETTINGS: Readonly<Record<SettingName, SettingSpec>> = {
  bingApiKey: { env: ["BING_WEBMASTER_API_KEY"], fromFile: (file) => file.bing?.apiKey },
  googleKeyFile: {
    env: ["GOOGLE_APPLICATION_CREDENTIALS"],
    fromFile: (file) => file.google?.keyFile,
  },
  // Only an environment variable can hold the raw key. The file keeps a path, never a key.
  googleServiceAccountKey: {
    env: ["GOOGLE_SERVICE_ACCOUNT_KEY", "GOOGLE_SERVICE_ACCOUNT_JSON"],
    fromFile: () => undefined,
  },
  indexNowKey: { env: ["INDEXNOW_KEY"], fromFile: (file) => file.indexnow?.key },
  indexNowKeyLocation: {
    env: ["INDEXNOW_KEY_LOCATION"],
    fromFile: (file) => file.indexnow?.keyLocation,
  },
};

export interface ResolvedSetting {
  readonly value: string | undefined;
  readonly source: "environment" | "file" | "none";
  /** The variable that gave the value, when `source` is `environment`. */
  readonly envName?: string;
  /** True when a variable hides a different value in the file. */
  readonly overridesFile: boolean;
}

let loadedFile: ConfigFile | undefined;

/** Reads the configuration file once. The server calls this at start and then never again. */
export function loadConfig(path: string = configFilePath()): ConfigFile {
  loadedFile = readConfigFile(path);
  return loadedFile;
}

/** Drops the loaded file, or replaces it. Tests use this. */
export function resetConfig(file?: ConfigFile): void {
  loadedFile = file;
}

function currentFile(): ConfigFile {
  return loadedFile ?? loadConfig();
}

/** Reads a variable. An empty or blank value counts as not set. */
export function readEnv(name: string): string | undefined {
  return process.env[name]?.trim() || undefined;
}

export function resolveSetting(name: SettingName): ResolvedSetting {
  const spec = SETTINGS[name];
  const envName = spec.env.find((candidate) => readEnv(candidate) !== undefined);
  const fileValue = spec.fromFile(currentFile())?.trim() || undefined;
  if (envName !== undefined) {
    return {
      value: readEnv(envName),
      source: "environment",
      envName,
      overridesFile: fileValue !== undefined,
    };
  }
  return {
    value: fileValue,
    source: fileValue === undefined ? "none" : "file",
    overridesFile: false,
  };
}

export function getSetting(name: SettingName): string | undefined {
  return resolveSetting(name).value;
}

/** The choice of the user for one group. The default is to ask. The file only sets it. */
export function getApprovalChoice(group: ConfigurableGroup): ApprovalChoice {
  return currentFile().approvals?.[group] ?? "ask";
}

/** Text for `status` and setup. It never shows a value. */
export function describeSource(setting: ResolvedSetting): string {
  if (setting.source === "environment") {
    const hint = setting.overridesFile ? "; the file value is not used" : "";
    return `set by environment variable ${setting.envName}${hint}`;
  }
  return setting.source === "file" ? "set in the configuration file" : "not set";
}

export function currentConfig(): ConfigFile {
  return currentFile();
}
