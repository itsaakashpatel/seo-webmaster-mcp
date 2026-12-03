import { parseArgs } from "node:util";

export const COMMANDS = ["serve", "setup", "status", "install"] as const;
export type CommandName = (typeof COMMANDS)[number];

/** What the user asked for. `bare` means that the user gave no command. */
export type CliRequest =
  | { readonly kind: "command"; readonly command: CommandName }
  | { readonly kind: "help" }
  | { readonly kind: "version" }
  | { readonly kind: "bare" }
  | { readonly kind: "unknown"; readonly input: string };

function isCommand(value: string): value is CommandName {
  return COMMANDS.some((command) => command === value);
}

function parseFlags(argv: readonly string[]): ReturnType<typeof parseArgs> | undefined {
  try {
    return parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" },
      },
    });
  } catch {
    // An unknown option. The caller shows the usage error.
    return undefined;
  }
}

/** Reads the arguments. No argument and no environment variable can change an approval. */
export function parseCliArguments(argv: readonly string[]): CliRequest {
  const parsed = parseFlags(argv);
  if (!parsed) {
    return { kind: "unknown", input: argv.join(" ") };
  }
  const [first, ...rest] = parsed.positionals;
  if (parsed.values.help) {
    return { kind: "help" };
  }
  if (parsed.values.version) {
    return { kind: "version" };
  }
  if (first === undefined) {
    return { kind: "bare" };
  }
  return isCommand(first) && rest.length === 0
    ? { kind: "command", command: first }
    : { kind: "unknown", input: argv.join(" ") };
}
