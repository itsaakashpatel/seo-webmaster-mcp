import { runTest, sayEnvNote } from "./helpers.js";
import { BING_STEPS } from "./text.js";
import type { SetupContext, Step } from "./types.js";

type BingChoice = "set" | "remove" | "back";

async function setKey(ctx: SetupContext): Promise<Step> {
  const { prompt, services, draft } = ctx;
  prompt.say(BING_STEPS);
  const apiKey = await prompt.secret("Paste the Bing API key (the input is hidden): ");
  if (apiKey === "") {
    prompt.say("No key was given. Nothing changed.");
    return "back";
  }
  const outcome = await runTest(
    ctx,
    async () => `Bing accepted the key. It lists ${await services.countBingSites(apiKey)} site(s).`,
    [apiKey],
  );
  if (outcome === "back") {
    return "back";
  }
  draft.config = { ...draft.config, bing: { apiKey } };
  sayEnvNote(ctx, "bingApiKey");
  return "done";
}

export async function setupBing(ctx: SetupContext): Promise<Step> {
  const choice = await ctx.prompt.choose<BingChoice>("Bing", [
    { value: "set", label: "Add or replace the key" },
    { value: "remove", label: "Remove the key" },
    { value: "back", label: "Back" },
  ]);
  if (choice === "set") {
    return setKey(ctx);
  }
  if (choice === "remove") {
    const { bing: _removed, ...rest } = ctx.draft.config;
    ctx.draft.config = rest;
    ctx.prompt.say("The Bing key will be removed when you save.");
    return "done";
  }
  return "back";
}
