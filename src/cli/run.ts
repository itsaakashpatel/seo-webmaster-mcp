import { SERVER_VERSION } from "../core/constants.js";
import { parseCliArguments, type CommandName } from "./args.js";
import { renderHelp } from "./help.js";
import { collectStatus, renderStatus } from "./status.js";

export const EXIT_OK = 0;
export const EXIT_FAILURE = 1;
export const EXIT_USAGE = 2;

export interface CliContext {
  readonly stdinIsTerminal: boolean;
  readonly anyEngineConfigured: () => boolean;
  readonly out: (text: string) => void;
  readonly err: (text: string) => void;
  readonly commands: Readonly<Record<CommandName, () => Promise<number>>>;
  /** Runs after the help text on a terminal, when no client has the server yet. */
  readonly offerInstall?: () => Promise<number>;
}

/** The commands that need no terminal. */
export function baseCommands(
  serve: () => Promise<void>,
  out: (text: string) => void,
): Pick<Record<CommandName, () => Promise<number>>, "serve" | "status"> {
  return {
    serve: async () => {
      await serve();
      return EXIT_OK;
    },
    status: () => {
      out(renderStatus(collectStatus()));
      return Promise.resolve(EXIT_OK);
    },
  };
}

/** Runs one command line. Returns the exit code. */
export async function runCli(argv: readonly string[], context: CliContext): Promise<number> {
  const request = parseCliArguments(argv);
  const help = (): string => renderHelp(context.anyEngineConfigured());
  switch (request.kind) {
    case "help":
      context.out(help());
      return EXIT_OK;
    case "version":
      context.out(SERVER_VERSION);
      return EXIT_OK;
    case "command":
      return context.commands[request.command]();
    case "bare":
      return runBare(context, help);
    default:
      context.err(`Unknown input: ${request.input}\n\n${help()}`);
      return EXIT_USAGE;
  }
}

async function runBare(context: CliContext, help: () => string): Promise<number> {
  // A client starts the server with a pipe on stdin. Old setups keep working.
  if (!context.stdinIsTerminal) {
    return context.commands.serve();
  }
  context.out(help());
  return (await context.offerInstall?.()) ?? EXIT_OK;
}
