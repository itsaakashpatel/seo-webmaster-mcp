import { currentConfig, loadConfig } from "../config/index.js";
import { configFilePath } from "../config/paths.js";
import { startServer } from "../server.js";
import { baseCommands, EXIT_FAILURE, type CliContext } from "./run.js";
import { runSetup } from "./setup/flow.js";
import { createSetupServices } from "./setup/services.js";
import { createTerminalPrompter } from "./terminal.js";

export interface CommandOptions {
  readonly out: (text: string) => void;
  readonly err: (text: string) => void;
  readonly stdinIsTerminal: boolean;
}

function setupCommand({ err, stdinIsTerminal }: CommandOptions): () => Promise<number> {
  return () => {
    if (!stdinIsTerminal) {
      err("The setup needs a terminal. Run seo-webmaster-mcp setup in a terminal window.");
      return Promise.resolve(EXIT_FAILURE);
    }
    loadConfig();
    return runSetup({
      prompt: createTerminalPrompter(),
      services: createSetupServices(),
      draft: { config: currentConfig() },
      configPath: configFilePath(),
    });
  };
}

/** The command table. */
export function createCommands(options: CommandOptions): Pick<CliContext, "commands"> {
  return {
    commands: { ...baseCommands(startServer, options.out), setup: setupCommand(options) },
  };
}
