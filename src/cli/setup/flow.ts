import { CONFIGURABLE_GROUPS, type ConfigFile } from "../../config/file.js";
import { describeSource, resolveSetting, type SettingName } from "../../config/index.js";
import { SetupCancelled } from "../prompter.js";
import { setupApprovals } from "./approvals.js";
import { setupBing } from "./bing.js";
import { maskKey } from "./helpers.js";
import { setupGoogle } from "./google.js";
import { setupIndexNow } from "./indexnow.js";
import { PLAIN_TEXT_NOTE, RESTART_NOTE } from "./text.js";
import type { SetupContext } from "./types.js";

type MainChoice = "google" | "bing" | "indexnow" | "approvals" | "save" | "cancel";

function status(config: ConfigFile, key: "google" | "bing" | "indexnow"): string {
  const labels: Readonly<Record<typeof key, string | undefined>> = {
    google: config.google ? "key file set" : undefined,
    bing: config.bing ? `configured (${maskKey(config.bing.apiKey)})` : undefined,
    indexnow: config.indexnow ? `configured (${maskKey(config.indexnow.key)})` : undefined,
  };
  return labels[key] ?? "not configured";
}

function envLine(label: string, name: SettingName): string[] {
  const setting = resolveSetting(name);
  return setting.source === "environment" ? [`  ${label}: ${describeSource(setting)}`] : [];
}

/** A summary of the draft. It never shows a key. */
export function renderSummary(config: ConfigFile): string {
  const approvals = CONFIGURABLE_GROUPS.map(
    (group) =>
      `    ${group}: ${config.approvals?.[group] === "run" ? "run without asking" : "ask first"}`,
  );
  return [
    "Summary:",
    `  Google: ${status(config, "google")}${config.google ? ` (${config.google.keyFile})` : ""}`,
    `  Bing: ${status(config, "bing")}`,
    `  IndexNow: ${status(config, "indexnow")}`,
    "  Approvals (read always runs):",
    ...approvals,
    ...envLine("Google key file", "googleKeyFile"),
    ...envLine("Bing", "bingApiKey"),
    ...envLine("IndexNow", "indexNowKey"),
  ].join("\n");
}

function mainOptions(config: ConfigFile) {
  return [
    { value: "google", label: `Google     ${status(config, "google")}` },
    { value: "bing", label: `Bing       ${status(config, "bing")}` },
    { value: "indexnow", label: `IndexNow   ${status(config, "indexnow")}` },
    { value: "approvals", label: "Approvals" },
    { value: "save", label: "Save and exit" },
    { value: "cancel", label: "Cancel" },
  ] as const;
}

async function save(ctx: SetupContext): Promise<boolean> {
  const { prompt, draft, configPath } = ctx;
  prompt.say(renderSummary(draft.config));
  prompt.say(`${PLAIN_TEXT_NOTE}\nFile: ${configPath}`);
  if (!(await prompt.confirm("Write the file now?"))) {
    return false;
  }
  ctx.services.saveConfig(draft.config);
  prompt.say(`Saved. ${RESTART_NOTE}`);
  await ctx.offerInstall?.();
  return true;
}

const SECTIONS: Readonly<
  Record<"google" | "bing" | "indexnow" | "approvals", (ctx: SetupContext) => Promise<unknown>>
> = {
  google: setupGoogle,
  bing: setupBing,
  indexnow: setupIndexNow,
  approvals: setupApprovals,
};

/** The main menu. It returns after a save or a cancel. Ctrl+C throws `SetupCancelled`. */
export async function runMainMenu(ctx: SetupContext): Promise<"saved" | "cancelled"> {
  const choice = await ctx.prompt.choose<MainChoice>(
    "Search engine:",
    mainOptions(ctx.draft.config),
  );
  if (choice === "cancel") {
    ctx.prompt.say("Cancelled. Nothing was saved.");
    return "cancelled";
  }
  if (choice === "save") {
    return (await save(ctx)) ? "saved" : runMainMenu(ctx);
  }
  await SECTIONS[choice](ctx);
  return runMainMenu(ctx);
}

/** Runs the setup. Cancel and Ctrl+C change nothing on the disk. */
export async function runSetup(ctx: SetupContext): Promise<number> {
  try {
    await runMainMenu(ctx);
    return 0;
  } catch (err: unknown) {
    if (err instanceof SetupCancelled) {
      ctx.prompt.say("Cancelled. Nothing was saved.");
      return 130;
    }
    throw err;
  }
}
