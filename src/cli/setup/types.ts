import type { ConfigFile } from "../../config/file.js";
import type { IndexingAccess } from "../../providers/google/probe.js";
import type { KeyFileCheck, KeyFileState } from "../../providers/indexnow/probe.js";
import type { Prompter } from "../prompter.js";

/** Every call to a search engine or to the disk. Tests replace it with stubs. */
export interface SetupServices {
  /**
   * Reads a service account key file. It returns the email and the absolute path. The error never
   * shows the content of the file.
   */
  readServiceAccount(path: string): { readonly email: string; readonly path: string };
  countGoogleSites(keyFile: string | undefined): Promise<number>;
  testGoogleIndexing(keyFile: string | undefined, siteUrl: string): Promise<IndexingAccess>;
  countBingSites(apiKey: string): Promise<number>;
  checkIndexNowKeyFile(check: KeyFileCheck): Promise<KeyFileState>;
  /** Never overwrites a file. */
  writeIndexNowKeyFile(folder: string, key: string): "written" | "exists";
  newIndexNowKey(): string;
  saveConfig(config: ConfigFile): void;
}

export interface SetupContext {
  readonly prompt: Prompter;
  readonly services: SetupServices;
  /** The choices in memory. Nothing reaches the disk until Save and exit. */
  readonly draft: { config: ConfigFile };
  readonly configPath: string;
  /** Runs after the save, when no client has the server yet. */
  readonly offerInstall?: () => Promise<void>;
}

export type Step = "done" | "back";
