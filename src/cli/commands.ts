import { startServer } from "../server.js";
import { baseCommands, type CliContext } from "./run.js";

/** The command table. Later phases add `setup` and `install` here. */
export function createCommands(out: (text: string) => void): Pick<CliContext, "commands"> {
  return { commands: { ...baseCommands(startServer, out) } };
}
