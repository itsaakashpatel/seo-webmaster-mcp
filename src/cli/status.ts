import {
  describeSource,
  getApprovalChoice,
  resolveSetting,
  type SettingName,
} from "../config/index.js";
import { CONFIGURABLE_GROUPS, type ConfigurableGroup } from "../config/file.js";
import { configFilePath } from "../config/paths.js";
import { isBingConfigured } from "../providers/bing/auth.js";
import { isGoogleConfigured } from "../providers/google/auth.js";
import { isIndexNowConfigured } from "../providers/indexnow/provider.js";

export interface EngineLine {
  readonly name: string;
  readonly configured: boolean;
  readonly source: string;
}

export interface StatusReport {
  readonly configPath: string;
  readonly engines: readonly EngineLine[];
  readonly approvals: Readonly<Record<ConfigurableGroup, string>>;
}

const GROUP_LABELS: Readonly<Record<ConfigurableGroup, string>> = {
  submit: "Submit URLs and sitemaps",
  visibility: "Change visibility",
  access: "Manage site access",
};

function describeChoice(group: ConfigurableGroup): string {
  return getApprovalChoice(group) === "run" ? "run without asking" : "ask first";
}

function describeGoogleSource(): string {
  const raw = resolveSetting("googleServiceAccountKey");
  const file = resolveSetting("googleKeyFile");
  const first = [raw, file].find((setting) => setting.source !== "none");
  return first ? describeSource(first) : "Application Default Credentials, if the file exists";
}

function line(name: string, configured: boolean, setting: SettingName | "google"): EngineLine {
  const source =
    setting === "google" ? describeGoogleSource() : describeSource(resolveSetting(setting));
  return { name, configured, source };
}

export function collectStatus(): StatusReport {
  const google = isGoogleConfigured();
  return {
    configPath: configFilePath(),
    engines: [
      line("Google Search Console", google, "google"),
      line("Google Indexing API", google, "google"),
      line("Bing Webmaster Tools", isBingConfigured(), "bingApiKey"),
      line("IndexNow", isIndexNowConfigured(), "indexNowKey"),
    ],
    approvals: {
      submit: describeChoice("submit"),
      visibility: describeChoice("visibility"),
      access: describeChoice("access"),
    },
  };
}

/** The text of `status`. It never shows a key. */
export function renderStatus(report: StatusReport): string {
  return [
    "Engines:",
    ...report.engines.map(
      (engine) =>
        `  ${engine.name.padEnd(26)}${engine.configured ? "configured    " : "not configured"}  ${engine.source}`,
    ),
    "",
    "Approvals:",
    `  ${"Read reports and data".padEnd(26)}always runs`,
    ...CONFIGURABLE_GROUPS.map(
      (group) => `  ${GROUP_LABELS[group].padEnd(26)}${report.approvals[group]}`,
    ),
    "",
    `Configuration file: ${report.configPath}`,
  ].join("\n");
}
