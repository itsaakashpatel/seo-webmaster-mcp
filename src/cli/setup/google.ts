import { runTest, sayEnvNote } from "./helpers.js";
import {
  GOOGLE_ADC_STEPS,
  GOOGLE_ADD_USER_STEP,
  GOOGLE_KEY_STEPS,
  INDEXING_INTRO,
  INDEXING_STEPS,
} from "./text.js";
import type { SetupContext, Step } from "./types.js";

type GoogleChoice = "keyFile" | "adc" | "remove" | "back";

function withKeyFile(ctx: SetupContext, keyFile: string | undefined): void {
  const { google: _old, ...rest } = ctx.draft.config;
  ctx.draft.config = keyFile === undefined ? rest : { ...rest, google: { keyFile } };
}

async function testSearchConsole(ctx: SetupContext, keyFile: string | undefined) {
  const outcome = await runTest(ctx, async () => {
    const count = await ctx.services.countGoogleSites(keyFile);
    const zero = count === 0 ? `\n${GOOGLE_ADD_USER_STEP}` : "";
    return `Google accepted the credentials. Search Console lists ${count} site(s).${zero}`;
  });
  return outcome;
}

async function askKeyFile(ctx: SetupContext): Promise<string | undefined> {
  const { prompt, services } = ctx;
  const path = (await prompt.line("Path to the service account key file: ")).trim();
  if (path === "") {
    return undefined;
  }
  try {
    const account = services.readServiceAccount(path);
    prompt.say(`Service account email: ${account.email}\n${GOOGLE_ADD_USER_STEP}`);
    // The server needs an absolute path, because it does not expand `~`.
    return account.path;
  } catch (err: unknown) {
    prompt.say(err instanceof Error ? err.message : "The file is not a service account key.");
    return undefined;
  }
}

/** Optional. A read call that gets the notification state of one URL checks the access. */
async function setupIndexing(ctx: SetupContext, keyFile: string | undefined): Promise<void> {
  const { prompt, services } = ctx;
  prompt.say(INDEXING_INTRO);
  if (!(await prompt.confirm("Configure the Google Indexing API now?"))) {
    return;
  }
  prompt.say(INDEXING_STEPS);
  const siteUrl = (
    await prompt.line("A URL on a property that you own, to test the access: ")
  ).trim();
  if (siteUrl === "") {
    return;
  }
  await runTest(ctx, async () => {
    const access = await services.testGoogleIndexing(keyFile, siteUrl);
    return access === "ok"
      ? "The Indexing API access works."
      : "Google answered 403. Enable the Indexing API, and make the service account an Owner of the property.";
  });
}

async function useKeyFile(ctx: SetupContext): Promise<Step> {
  ctx.prompt.say(GOOGLE_KEY_STEPS);
  const keyFile = await askKeyFile(ctx);
  if (keyFile === undefined) {
    return "back";
  }
  if ((await testSearchConsole(ctx, keyFile)) === "back") {
    return "back";
  }
  withKeyFile(ctx, keyFile);
  sayEnvNote(ctx, "googleKeyFile");
  await setupIndexing(ctx, keyFile);
  return "done";
}

async function useAdc(ctx: SetupContext): Promise<Step> {
  ctx.prompt.say(GOOGLE_ADC_STEPS);
  await ctx.prompt.line("Press Enter when you finish the sign-in. ");
  if ((await testSearchConsole(ctx, undefined)) === "back") {
    return "back";
  }
  // Application Default Credentials need no stored value.
  withKeyFile(ctx, undefined);
  return "done";
}

export async function setupGoogle(ctx: SetupContext): Promise<Step> {
  const choice = await ctx.prompt.choose<GoogleChoice>("Google", [
    { value: "keyFile", label: "Service account key file (recommended)" },
    { value: "adc", label: "Application Default Credentials" },
    { value: "remove", label: "Remove" },
    { value: "back", label: "Back" },
  ]);
  if (choice === "keyFile") {
    return useKeyFile(ctx);
  }
  if (choice === "adc") {
    return useAdc(ctx);
  }
  if (choice === "remove") {
    withKeyFile(ctx, undefined);
    ctx.prompt.say("The Google key file path will be removed when you save.");
    return "done";
  }
  return "back";
}
