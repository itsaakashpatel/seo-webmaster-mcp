import { getErrorMessage } from "../../core/errors.js";
import type { Prompter } from "../prompter.js";
import {
  CLIENT_LABELS,
  configPathOf,
  findClients,
  type ClientId,
  type InstallEnv,
} from "./clients.js";
import { describeCommand, SERVER_ENTRY_NAME, type ServerCommand } from "./command.js";
import { applyJsonInstall, entryOf, InstallFileError, planJsonInstall } from "./json-config.js";

export interface InstallContext {
  readonly prompt: Prompter;
  readonly install: InstallEnv;
  readonly command: ServerCommand;
}

type Plan =
  | { readonly kind: "already" }
  | { readonly kind: "claude-code"; readonly args: readonly string[] }
  | { readonly kind: "json"; readonly change: ReturnType<typeof planJsonInstall> };

const EXIT_OK = 0;
const EXIT_FAILURE = 1;

function claudeAddArgs(command: ServerCommand): string[] {
  return [
    "mcp",
    "add",
    "--scope",
    "user",
    SERVER_ENTRY_NAME,
    "--",
    command.command,
    ...command.args,
  ];
}

async function planFor(client: ClientId, ctx: InstallContext): Promise<Plan> {
  if (client === "claude-code") {
    const known = await ctx.install.run("claude", ["mcp", "get", SERVER_ENTRY_NAME]);
    return known.code === 0
      ? { kind: "already" }
      : { kind: "claude-code", args: claudeAddArgs(ctx.command) };
  }
  const path = configPathOf(client, ctx.install);
  if (path === undefined) {
    throw new Error(`The client ${client} has no configuration file.`);
  }
  const change = planJsonInstall(path, ctx.command);
  return change.kind === "already" ? { kind: "already" } : { kind: "json", change };
}

/** The clients that already have the server. */
export async function findInstalled(ctx: InstallContext): Promise<ClientId[]> {
  const clients = await findClients(ctx.install);
  const plans = await Promise.all(
    clients.map(
      async (client) => [client, await planFor(client, ctx).catch(() => undefined)] as const,
    ),
  );
  return plans.filter(([, plan]) => plan?.kind === "already").map(([client]) => client);
}

function showChange(
  client: ClientId,
  plan: Exclude<Plan, { kind: "already" }>,
  ctx: InstallContext,
): void {
  const { prompt } = ctx;
  prompt.say(`This changes ${CLIENT_LABELS[client]}:`);
  if (plan.kind === "claude-code") {
    prompt.say(`  claude ${plan.args.join(" ")}`);
    return;
  }
  const entry = JSON.stringify({ [SERVER_ENTRY_NAME]: entryOf(ctx.command) }, null, 2);
  if (plan.change.kind === "change") {
    prompt.say(
      `  File: ${plan.change.path}\n  The install adds this entry and keeps all other entries:\n${entry}`,
    );
  }
  if (client === "claude-desktop") {
    prompt.say("Quit Claude Desktop before you continue.");
  }
}

async function apply(
  plan: Exclude<Plan, { kind: "already" }>,
  ctx: InstallContext,
): Promise<number> {
  if (plan.kind === "claude-code") {
    const result = await ctx.install.run("claude", plan.args);
    if (result.code !== 0) {
      ctx.prompt.say(`The command failed: ${result.output}`);
      return EXIT_FAILURE;
    }
    return EXIT_OK;
  }
  if (plan.change.kind !== "change") {
    return EXIT_OK;
  }
  const backup = applyJsonInstall(plan.change);
  ctx.prompt.say(backup ? `Backup of the old file: ${backup}` : "The install created the file.");
  return EXIT_OK;
}

async function installInto(client: ClientId, ctx: InstallContext): Promise<number> {
  const plan = await planFor(client, ctx);
  if (plan.kind === "already") {
    ctx.prompt.say(
      `The server is already in ${CLIENT_LABELS[client]}. The install changed nothing.`,
    );
    return EXIT_OK;
  }
  ctx.prompt.say(`Command that the client will run: ${describeCommand(ctx.command)}`);
  showChange(client, plan, ctx);
  if (!(await ctx.prompt.confirm("Make this change?", false))) {
    ctx.prompt.say("Cancelled. The install changed nothing.");
    return EXIT_OK;
  }
  const code = await apply(plan, ctx);
  if (code === EXIT_OK) {
    ctx.prompt.say(`Done. Restart ${CLIENT_LABELS[client]} to load the server.`);
  }
  return code;
}

/** Adds the server to one client that the user picks. */
export async function runInstall(ctx: InstallContext): Promise<number> {
  const clients = await findClients(ctx.install);
  if (clients.length === 0) {
    ctx.prompt.say("The install found no supported client: Claude Code, Claude Desktop or Cursor.");
    return EXIT_FAILURE;
  }
  const client = await ctx.prompt.choose(
    "Add the server to which client?",
    clients.map((id) => ({ value: id, label: CLIENT_LABELS[id] })),
  );
  try {
    return await installInto(client, ctx);
  } catch (err: unknown) {
    ctx.prompt.say(err instanceof InstallFileError ? err.message : getErrorMessage(err));
    return EXIT_FAILURE;
  }
}

/** Asks to install when no found client has the server yet. */
export async function offerInstall(ctx: InstallContext): Promise<number> {
  const [clients, installed] = await Promise.all([findClients(ctx.install), findInstalled(ctx)]);
  if (clients.length === 0 || installed.length > 0) {
    return EXIT_OK;
  }
  if (!(await ctx.prompt.confirm("Add this server to a client now?", false))) {
    return EXIT_OK;
  }
  return runInstall(ctx);
}
