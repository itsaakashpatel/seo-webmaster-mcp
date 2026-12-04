import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import { isRecord } from "../core/guards.js";

export const APPROVAL_CHOICES = ["ask", "run"] as const;
export type ApprovalChoice = (typeof APPROVAL_CHOICES)[number];

/** The groups that the user can set to "run without asking". `read` never asks. */
export const CONFIGURABLE_GROUPS = ["submit", "visibility", "access"] as const;
export type ConfigurableGroup = (typeof CONFIGURABLE_GROUPS)[number];

export interface ConfigFile {
  readonly bing?: { readonly apiKey: string };
  readonly google?: { readonly keyFile: string };
  readonly indexnow?: { readonly key: string; readonly keyLocation?: string };
  readonly approvals?: Readonly<Partial<Record<ConfigurableGroup, ApprovalChoice>>>;
}

const choice = z.enum(APPROVAL_CHOICES).optional();

const CONFIG_SCHEMA: z.ZodType<ConfigFile> = z.object({
  bing: z.object({ apiKey: z.string().min(1) }).optional(),
  google: z.object({ keyFile: z.string().min(1) }).optional(),
  indexnow: z
    .object({ key: z.string().min(1), keyLocation: z.string().min(1).optional() })
    .optional(),
  approvals: z.object({ submit: choice, visibility: choice, access: choice }).optional(),
});

/** A configuration problem. The message never shows the content of the file. */
export class ConfigError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ConfigError";
  }
}

function invalid(path: string, cause?: unknown): ConfigError {
  return new ConfigError(
    `The configuration file "${path}" is not valid. Fix it, delete it, or run \`seo-webmaster-mcp setup\`.`,
    { cause },
  );
}

/** Reads and checks the file. A missing file gives an empty configuration. */
export function readConfigFile(path: string): ConfigFile {
  if (!existsSync(path)) {
    return {};
  }
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(path, "utf8"));
  } catch (err: unknown) {
    // The parser message can quote the content, so it is not copied into the error.
    throw invalid(path, err);
  }
  const parsed = isRecord(json) ? CONFIG_SCHEMA.safeParse(json) : undefined;
  if (!parsed?.success) {
    throw invalid(path);
  }
  return parsed.data;
}

/**
 * Writes the file with mode 600 in a folder with mode 700. It writes a temporary file first and
 * then renames it, so a reader never sees a half-written file.
 */
export function writeConfigFile(path: string, config: ConfigFile): void {
  const dir = dirname(path);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
  const temp = join(dir, `.config-${process.pid}-${Date.now()}.tmp`);
  writeFileSync(temp, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600, flag: "wx" });
  chmodSync(temp, 0o600);
  renameSync(temp, path);
}
