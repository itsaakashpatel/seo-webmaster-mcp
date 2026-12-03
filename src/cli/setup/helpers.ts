import { describeSource, resolveSetting, type SettingName } from "../../config/index.js";
import { getErrorMessage } from "../../core/errors.js";
import { redactSecret } from "../../core/secrets.js";
import type { SetupContext } from "./types.js";

export type TestOutcome = "ok" | "keep" | "back";

/** The last 4 characters of a key at most. The setup never shows more. */
export function maskKey(key: string): string {
  return key.length > 8 ? `ends with ${key.slice(-4)}` : "set";
}

/** The note about an environment variable that has priority over the file. */
export function envNote(name: SettingName): string | undefined {
  const setting = resolveSetting(name);
  return setting.source === "environment" ? describeSource(setting) : undefined;
}

export function sayEnvNote(ctx: SetupContext, name: SettingName): void {
  const note = envNote(name);
  if (note) {
    ctx.prompt.say(`Note: ${note}.`);
  }
}

/**
 * Runs a test. If it fails, the user can try again, keep the value anyway, or go back. The
 * message never contains a secret.
 */
export async function runTest(
  ctx: SetupContext,
  action: () => Promise<string>,
  secrets: readonly string[] = [],
): Promise<TestOutcome> {
  try {
    ctx.prompt.say(await action());
    return "ok";
  } catch (err: unknown) {
    const message = secrets.reduce(redactSecret, getErrorMessage(err));
    ctx.prompt.say(`The test failed: ${message}`);
    const next = await ctx.prompt.choose("What now?", [
      { value: "retry", label: "Try again" },
      { value: "keep", label: "Keep it anyway" },
      { value: "back", label: "Go back" },
    ]);
    return next === "retry" ? runTest(ctx, action, secrets) : next;
  }
}
