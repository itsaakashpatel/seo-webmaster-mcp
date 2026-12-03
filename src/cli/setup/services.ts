import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { writeConfigFile } from "../../config/file.js";
import { configFilePath } from "../../config/paths.js";
import { isRecord } from "../../core/guards.js";
import { countBingSitesForKey } from "../../providers/bing/auth.js";
import { countSearchConsoleSites, testIndexingAccess } from "../../providers/google/probe.js";
import { checkIndexNowKeyFile } from "../../providers/indexnow/probe.js";
import type { SetupServices } from "./types.js";

/** Expands a leading `~` and makes the path absolute. */
export function expandPath(path: string): string {
  const expanded = path.startsWith("~") ? join(homedir(), path.slice(1)) : path;
  return resolve(expanded);
}

function readServiceAccount(path: string): { readonly email: string; readonly path: string } {
  const full = expandPath(path);
  const name = basename(full);
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(full, "utf8"));
  } catch {
    // The error text of the parser can quote the file. The message shows the base name only.
    throw new Error(`The setup cannot read "${name}" as a JSON file.`);
  }
  if (!isRecord(json) || json.type !== "service_account" || typeof json.client_email !== "string") {
    throw new Error(`"${name}" is not a service account key file.`);
  }
  return { email: json.client_email, path: full };
}

function writeIndexNowKeyFile(folder: string, key: string): "written" | "exists" {
  const file = join(expandPath(folder), `${key}.txt`);
  try {
    // The `wx` flag fails when the file exists, so the setup never overwrites a file.
    writeFileSync(file, key, { flag: "wx" });
    return "written";
  } catch (err: unknown) {
    if (isRecord(err) && err.code === "EEXIST") {
      return "exists";
    }
    throw new Error(`The setup cannot write the key file in "${basename(folder)}".`, {
      cause: err,
    });
  }
}

/** The services of a real setup. They only read from the search engines. */
export function createSetupServices(): SetupServices {
  return {
    readServiceAccount,
    countGoogleSites: countSearchConsoleSites,
    testGoogleIndexing: testIndexingAccess,
    countBingSites: countBingSitesForKey,
    checkIndexNowKeyFile,
    writeIndexNowKeyFile,
    newIndexNowKey: () => randomBytes(16).toString("hex"),
    saveConfig: (config) => {
      writeConfigFile(configFilePath(), config);
    },
  };
}
