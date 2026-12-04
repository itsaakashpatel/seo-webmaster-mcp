#!/usr/bin/env node
import { ConfigError } from "./config/file.js";
import { isAnyEngineConfigured } from "./cli/engines.js";
import { createCommands } from "./cli/commands.js";
import { EXIT_FAILURE, runCli } from "./cli/run.js";
import { getErrorMessage } from "./core/errors.js";

const out = (text: string): void => console.log(text);
const err = (text: string): void => console.error(text);

async function main(): Promise<number> {
  const stdinIsTerminal = process.stdin.isTTY === true;
  return runCli(process.argv.slice(2), {
    stdinIsTerminal,
    anyEngineConfigured: isAnyEngineConfigured,
    out,
    err,
    ...createCommands({ out, err, stdinIsTerminal }),
  });
}

main()
  .then((code) => {
    if (code !== 0) {
      process.exitCode = code;
    }
  })
  .catch((error: unknown) => {
    // A configuration error has a clear message. Other errors show the stack for a bug report.
    const message =
      error instanceof ConfigError ? error.message : `Fatal error: ${getErrorMessage(error)}`;
    console.error(message);
    process.exit(EXIT_FAILURE);
  });
