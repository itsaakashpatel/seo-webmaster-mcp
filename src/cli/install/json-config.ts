import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { isRecord } from "../../core/guards.js";
import { SERVER_ENTRY_NAME, type ServerCommand } from "./command.js";

export type JsonPlan =
  | { readonly kind: "already" }
  | {
      readonly kind: "change";
      readonly path: string;
      /** The new content of the whole file. */
      readonly next: string;
      readonly exists: boolean;
    };

/** The file cannot be used. The message shows the base name and never the content. */
export class InstallFileError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "InstallFileError";
  }
}

export function entryOf(command: ServerCommand): { command: string; args: string[] } {
  return { command: command.command, args: [...command.args] };
}

function parseExisting(path: string): Record<string, unknown> {
  const name = basename(path);
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(path, "utf8"));
  } catch (err: unknown) {
    // The parser message can quote the file, so the error does not copy it.
    throw new InstallFileError(`"${name}" is not valid JSON. The install changed nothing.`, {
      cause: err,
    });
  }
  if (!isRecord(json)) {
    throw new InstallFileError(`"${name}" is not a JSON object. The install changed nothing.`);
  }
  return json;
}

function serversOf(path: string, config: Record<string, unknown>): Record<string, unknown> {
  const servers = config.mcpServers;
  if (servers === undefined) {
    return {};
  }
  if (!isRecord(servers)) {
    throw new InstallFileError(
      `"${basename(path)}" has an mcpServers value that is not an object. The install changed nothing.`,
    );
  }
  return servers;
}

/** Plans the change. It keeps all other entries. It writes nothing. */
export function planJsonInstall(path: string, command: ServerCommand): JsonPlan {
  const exists = existsSync(path);
  const config = exists ? parseExisting(path) : {};
  const servers = serversOf(path, config);
  if (SERVER_ENTRY_NAME in servers) {
    return { kind: "already" };
  }
  const next = {
    ...config,
    mcpServers: { ...servers, [SERVER_ENTRY_NAME]: entryOf(command) },
  };
  return { kind: "change", path, next: `${JSON.stringify(next, null, 2)}\n`, exists };
}

/** Writes a backup of the old file, then the new file through a temporary file and a rename. */
export function applyJsonInstall(plan: Extract<JsonPlan, { kind: "change" }>): string | undefined {
  const { path, next, exists } = plan;
  mkdirSync(dirname(path), { recursive: true });
  const backup = exists ? `${path}.backup-${Date.now()}` : undefined;
  if (backup) {
    copyFileSync(path, backup);
  }
  const mode = exists ? statSync(path).mode & 0o777 : 0o600;
  const temp = join(dirname(path), `.${basename(path)}.${process.pid}.tmp`);
  writeFileSync(temp, next, { mode, flag: "w" });
  chmodSync(temp, mode);
  renameSync(temp, path);
  return backup;
}
