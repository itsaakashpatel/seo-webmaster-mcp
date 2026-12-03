import { parseHttpUrl } from "../../core/urls.js";
import { runTest } from "./helpers.js";
import { INDEXNOW_NEW_KEY_NOTE } from "./text.js";
import type { SetupContext, Step } from "./types.js";

type IndexNowChoice = "existing" | "create" | "remove" | "back";

const KEY_RE = /^[A-Za-z0-9-]{8,128}$/;

export function isValidIndexNowKey(key: string): boolean {
  return KEY_RE.test(key);
}

async function askExistingKey(ctx: SetupContext): Promise<string | undefined> {
  const key = await ctx.prompt.secret("Paste the IndexNow key (the input is hidden): ");
  if (!isValidIndexNowKey(key)) {
    ctx.prompt.say("The key must have 8 to 128 letters, digits or - characters. Nothing changed.");
    return undefined;
  }
  return key;
}

/** Creates a key and writes its file. Without the file, the key is lost, so it is not saved. */
async function createKey(ctx: SetupContext): Promise<string | undefined> {
  const { prompt, services } = ctx;
  prompt.say(INDEXNOW_NEW_KEY_NOTE);
  const folder = (await prompt.line("Folder for the key file: ")).trim();
  if (folder === "") {
    prompt.say("No folder was given. The setup did not create a key.");
    return undefined;
  }
  const key = services.newIndexNowKey();
  if (services.writeIndexNowKeyFile(folder, key) === "exists") {
    prompt.say("A file with this name already exists. The setup did not overwrite it. Try again.");
    return undefined;
  }
  prompt.say(`The key file is in ${folder}. Upload it to the root of your site.`);
  return key;
}

async function askKeyLocation(ctx: SetupContext): Promise<string | undefined> {
  const text = (
    await ctx.prompt.line("Key file URL, if it is not at the site root (optional): ")
  ).trim();
  if (text === "") {
    return undefined;
  }
  if (!parseHttpUrl(text)) {
    ctx.prompt.say("This is not a full http(s) URL. The setup ignores it.");
    return undefined;
  }
  return text;
}

async function checkSite(ctx: SetupContext, key: string, keyLocation: string | undefined) {
  const siteUrl = (await ctx.prompt.line("Site URL to check the key file (optional): ")).trim();
  if (siteUrl === "") {
    return;
  }
  await runTest(ctx, async () => {
    const state = await ctx.services.checkIndexNowKeyFile({ siteUrl, key, keyLocation });
    if (state === "match") {
      return "The key file is on the site, and its content is correct.";
    }
    return state === "missing"
      ? "The key file is not on the site yet. The setup keeps the key. Upload the file named <key>.txt to the site root."
      : "A file exists, but its content is not the key. Fix the file on the site.";
  }, [key]);
}

async function setKey(ctx: SetupContext, choice: "existing" | "create"): Promise<Step> {
  const key = choice === "existing" ? await askExistingKey(ctx) : await createKey(ctx);
  if (key === undefined) {
    return "back";
  }
  const keyLocation = await askKeyLocation(ctx);
  await checkSite(ctx, key, keyLocation);
  ctx.draft.config = {
    ...ctx.draft.config,
    indexnow: { key, ...(keyLocation && { keyLocation }) },
  };
  return "done";
}

export async function setupIndexNow(ctx: SetupContext): Promise<Step> {
  const choice = await ctx.prompt.choose<IndexNowChoice>("IndexNow", [
    { value: "existing", label: "Use an existing key" },
    { value: "create", label: "Create a new key" },
    { value: "remove", label: "Remove" },
    { value: "back", label: "Back" },
  ]);
  if (choice === "existing" || choice === "create") {
    return setKey(ctx, choice);
  }
  if (choice === "remove") {
    const { indexnow: _removed, ...rest } = ctx.draft.config;
    ctx.draft.config = rest;
    ctx.prompt.say("The IndexNow key will be removed when you save.");
    return "done";
  }
  return "back";
}
