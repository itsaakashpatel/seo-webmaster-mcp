import { homedir } from "node:os";
import { currentConfig, loadConfig } from "../config/index.js";
import { configFilePath } from "../config/paths.js";
import { startServer } from "../server.js";
import { resolveServerCommand } from "./install/command.js";
import { runCommand } from "./install/exec.js";
import { offerInstall, runInstall, type InstallContext } from "./install/flow.js";
import { baseCommands, EXIT_FAILURE, type CliContext } from "./run.js";
import { runSetup } from "./setup/flow.js";
import { createSetupServices } from "./setup/services.js";
import { createTerminalPrompter } from "./terminal.js";

export interface CommandOptions {
  readonly out: (text: string) => void;
  readonly err: (text: string) => void;
  readonly stdinIsTerminal: boolean;
}

function installContext(): InstallContext {
  return {
    prompt: createTerminalPrompter(),
    install: { platform: process.platform, home: homedir(), env: process.env, run: runCommand },
    command: resolveServerCommand({
      scriptPath: process.argv[1],
      execPath: process.execPath,
      platform: process.platform,
      env: process.env,
    }),
  };
}

function needsTerminal({ err, stdinIsTerminal }: CommandOptions, name: string): boolean {
  if (stdinIsTerminal) {
    return false;
  }
  err(`The ${name} needs a terminal. Run seo-webmaster-mcp ${name} in a terminal window.`);
  return true;
}

function setupCommand(options: CommandOptions): () => Promise<number> {
  return async () => {
    if (needsTerminal(options, "setup")) {
      return EXIT_FAILURE;
    }
    loadConfig();
    const install = installContext();
    return runSetup({
      prompt: install.prompt,
      services: createSetupServices(),
      draft: { config: currentConfig() },
      configPath: configFilePath(),
      offerInstall: async () => {
        await offerInstall(install);
      },
    });
  };
}

function installCommand(options: CommandOptions): () => Promise<number> {
  return () =>
    needsTerminal(options, "install")
      ? Promise.resolve(EXIT_FAILURE)
      : runInstall(installContext());
}

/** The command table. */
export function createCommands(
  options: CommandOptions,
): Pick<CliContext, "commands" | "offerInstall"> {
  return {
    commands: {
      ...baseCommands(startServer, options.out),
      setup: setupCommand(options),
      install: installCommand(options),
    },
    offerInstall: () => offerInstall(installContext()),
  };
}
