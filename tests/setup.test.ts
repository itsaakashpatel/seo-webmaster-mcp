import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SetupCancelled, type CheckboxResult, type Prompter } from "../build/cli/prompter.js";
import type { CheckboxItem, MenuOption } from "../build/cli/screens.js";
import { runSetup } from "../build/cli/setup/flow.js";
import { createSetupServices } from "../build/cli/setup/services.js";
import type { SetupServices } from "../build/cli/setup/types.js";
import { readConfigFile, type ConfigFile } from "../build/config/file.js";
import { configFilePath } from "../build/config/paths.js";
import { resetConfig } from "../build/config/index.js";

const BING_KEY = "BINGKEY-0123456789-SECRET";
const INDEXNOW_KEY = "indexnowkey0123456789secret";

type Answer =
  | ["choose", string]
  | ["line", string]
  | ["secret", string]
  | ["confirm", boolean]
  | ["checkbox", "cancel" | Record<string, boolean>]
  | ["cancel-key"];

/** A prompter that reads scripted answers and records all output, including the questions. */
class ScriptedPrompter implements Prompter {
  readonly output: string[] = [];
  readonly secrets: string[] = [];
  private readonly answers: Answer[];
  constructor(answers: Answer[]) {
    this.answers = answers;
  }

  private take(kind: string): Answer {
    const answer = this.answers.shift();
    assert.ok(answer, `no answer is left for ${kind}`);
    if (answer[0] === "cancel-key") {
      throw new SetupCancelled();
    }
    assert.equal(answer[0], kind, `expected ${kind}, got ${answer[0]}`);
    return answer;
  }

  say(text: string): void {
    this.output.push(text);
  }
  async line(question: string): Promise<string> {
    this.output.push(question);
    return String(this.take("line")[1]);
  }
  async secret(question: string): Promise<string> {
    this.output.push(question);
    const value = String(this.take("secret")[1]);
    this.secrets.push(value);
    return value;
  }
  async choose<T extends string>(title: string, options: readonly MenuOption<T>[]): Promise<T> {
    this.output.push(title, ...options.map((option) => option.label));
    const value = String(this.take("choose")[1]);
    assert.ok(
      options.some((option) => option.value === value),
      `${value} is not an option of ${title}`,
    );
    return value as T;
  }
  async confirm(question: string): Promise<boolean> {
    this.output.push(question);
    return Boolean(this.take("confirm")[1]);
  }
  async checkbox(title: string, items: readonly CheckboxItem[]): Promise<CheckboxResult> {
    this.output.push(title, ...items.map((item) => `${item.label} ${item.note}`));
    const value = this.take("checkbox")[1];
    const current = Object.fromEntries(items.map((item) => [item.id, item.checked]));
    return value === "cancel"
      ? { outcome: "cancel", checked: current }
      : { outcome: "submit", checked: { ...current, ...(value as Record<string, boolean>) } };
  }
  get text(): string {
    return this.output.join("\n");
  }
}

interface Harness {
  prompt: ScriptedPrompter;
  saved: ConfigFile[];
  calls: string[];
  run: () => Promise<number>;
  draft: { config: ConfigFile };
}

function harness(
  answers: Answer[],
  overrides: Partial<SetupServices> = {},
  start: ConfigFile = {},
): Harness {
  const prompt = new ScriptedPrompter(answers);
  const saved: ConfigFile[] = [];
  const calls: string[] = [];
  const services: SetupServices = {
    readServiceAccount: (path) => ({ email: "robot@project.iam.gserviceaccount.com", path }),
    countGoogleSites: async () => {
      calls.push("google-sites");
      return 2;
    },
    testGoogleIndexing: async () => {
      calls.push("google-indexing");
      return "ok";
    },
    countBingSites: async (key) => {
      calls.push(`bing-sites:${key === BING_KEY}`);
      return 3;
    },
    checkIndexNowKeyFile: async () => {
      calls.push("indexnow-file");
      return "match";
    },
    writeIndexNowKeyFile: (folder) => {
      calls.push(`write-file:${folder}`);
      return "written";
    },
    newIndexNowKey: () => INDEXNOW_KEY,
    saveConfig: (config) => {
      saved.push(config);
    },
    ...overrides,
  };
  const draft = { config: start };
  const ctx = { prompt, services, draft, configPath: "/test/config.json" };
  return { prompt, saved, calls, run: () => runSetup(ctx), draft };
}

function withCleanEnv<T>(action: () => Promise<T>): Promise<T> {
  const names = ["BING_WEBMASTER_API_KEY", "INDEXNOW_KEY", "GOOGLE_APPLICATION_CREDENTIALS"];
  const saved = names.map((name) => [name, process.env[name]] as const);
  for (const name of names) {
    delete process.env[name];
  }
  resetConfig({});
  return action().finally(() => {
    for (const [name, value] of saved) {
      if (value !== undefined) {
        process.env[name] = value;
      }
    }
    resetConfig();
  });
}

function assertNoSecret(text: string, ...secrets: string[]): void {
  for (const secret of secrets) {
    assert.ok(!text.includes(secret), `the output shows a secret: ${secret.slice(0, 6)}...`);
  }
}

test("Bing and approvals: the key goes to the file only after Save, and no output shows it", async () => {
  await withCleanEnv(async () => {
    const h = harness([
      ["choose", "bing"],
      ["choose", "set"],
      ["secret", BING_KEY],
      ["choose", "approvals"],
      ["checkbox", { submit: true, visibility: true }],
      ["line", "visibility"],
      ["choose", "save"],
      ["confirm", true],
    ]);
    assert.equal(await h.run(), 0);
    assert.deepEqual(h.saved, [
      {
        bing: { apiKey: BING_KEY },
        approvals: { submit: "run", visibility: "run", access: "ask" },
      },
    ]);
    assert.deepEqual(h.calls, ["bing-sites:true"]);
    assertNoSecret(h.prompt.text, BING_KEY);
    assert.match(h.prompt.text, /lists 3 site\(s\)/);
    assert.match(h.prompt.text, /stored as plain text/);
    assert.match(h.prompt.text, /Restart your MCP client/);
    assert.match(h.prompt.text, /ends with SRET|ends with CRET/);
  });
});

test("Cancel writes nothing, and a declined write does not save", async () => {
  await withCleanEnv(async () => {
    const cancelled = harness([
      ["choose", "bing"],
      ["choose", "set"],
      ["secret", BING_KEY],
      ["choose", "cancel"],
    ]);
    assert.equal(await cancelled.run(), 0);
    assert.deepEqual(cancelled.saved, []);

    const declined = harness([
      ["choose", "bing"],
      ["choose", "set"],
      ["secret", BING_KEY],
      ["choose", "save"],
      ["confirm", false],
      ["choose", "cancel"],
    ]);
    assert.equal(await declined.run(), 0);
    assert.deepEqual(declined.saved, []);
  });
});

test("Ctrl+C at any step writes nothing and exits with 130", async () => {
  await withCleanEnv(async () => {
    const h = harness([
      ["choose", "bing"],
      ["choose", "set"],
      ["secret", BING_KEY],
      ["choose", "bing"],
      ["cancel-key"],
    ]);
    assert.equal(await h.run(), 130);
    assert.deepEqual(h.saved, []);
    assertNoSecret(h.prompt.text, BING_KEY);
  });
});

test("a failed test offers retry, keep and back, and its message hides the key", async () => {
  await withCleanEnv(async () => {
    let attempts = 0;
    const h = harness(
      [
        ["choose", "bing"],
        ["choose", "set"],
        ["secret", BING_KEY],
        ["choose", "retry"],
        ["choose", "keep"],
        ["choose", "save"],
        ["confirm", true],
      ],
      {
        countBingSites: async () => {
          attempts += 1;
          throw new Error(`rejected the key ${BING_KEY}`);
        },
      },
    );
    await h.run();
    assert.equal(attempts, 2);
    assertNoSecret(h.prompt.text, BING_KEY);
    assert.match(h.prompt.text, /The test failed: rejected the key \[redacted\]/);
    assert.deepEqual(h.saved[0]?.bing, { apiKey: BING_KEY });
  });
});

test("Go back after a failed test keeps the earlier value", async () => {
  await withCleanEnv(async () => {
    const h = harness(
      [
        ["choose", "bing"],
        ["choose", "set"],
        ["secret", "NEWKEY-1234567890"],
        ["choose", "back"],
        ["choose", "save"],
        ["confirm", true],
      ],
      {
        countBingSites: async () => {
          throw new Error("no");
        },
      },
      { bing: { apiKey: "OLDKEY-1234567890" } },
    );
    await h.run();
    assert.deepEqual(h.saved[0]?.bing, { apiKey: "OLDKEY-1234567890" });
  });
});

test("Google key file: the setup shows the email, tests, and offers the Indexing API", async () => {
  await withCleanEnv(async () => {
    const h = harness([
      ["choose", "google"],
      ["choose", "keyFile"],
      ["line", "/keys/sa.json"],
      ["confirm", true],
      ["line", "https://example.com/job"],
      ["choose", "save"],
      ["confirm", true],
    ]);
    await h.run();
    assert.deepEqual(h.calls, ["google-sites", "google-indexing"]);
    assert.deepEqual(h.saved[0], { google: { keyFile: "/keys/sa.json" } });
    assert.match(h.prompt.text, /robot@project\.iam\.gserviceaccount\.com/);
    assert.match(
      h.prompt.text,
      /only for JobPosting and BroadcastEvent pages|JobPosting and BroadcastEvent/,
    );
    assert.match(h.prompt.text, /Indexing API access works/);
  });
});

test("Google shows the add-user step again for zero sites, and the 403 message for the Indexing API", async () => {
  await withCleanEnv(async () => {
    const h = harness(
      [
        ["choose", "google"],
        ["choose", "keyFile"],
        ["line", "/keys/sa.json"],
        ["confirm", true],
        ["line", "https://example.com/job"],
        ["choose", "cancel"],
      ],
      { countGoogleSites: async () => 0, testGoogleIndexing: async () => "forbidden" },
    );
    await h.run();
    assert.match(h.prompt.text, /lists 0 site\(s\)\.\nAdd this email as a user/);
    assert.match(h.prompt.text, /Google answered 403/);
  });
});

test("Google with a bad key file shows a message and keeps the earlier value", async () => {
  await withCleanEnv(async () => {
    const h = harness(
      [
        ["choose", "google"],
        ["choose", "keyFile"],
        ["line", "/keys/bad.json"],
        ["choose", "cancel"],
      ],
      {
        readServiceAccount: () => {
          throw new Error('"bad.json" is not a service account key file.');
        },
      },
      { google: { keyFile: "/keys/old.json" } },
    );
    await h.run();
    assert.match(h.prompt.text, /"bad\.json" is not a service account key file\./);
    assert.deepEqual(h.draft.config, { google: { keyFile: "/keys/old.json" } });
  });
});

test("Google with ADC shows the command, does not run it, and stores no key file", async () => {
  await withCleanEnv(async () => {
    const h = harness(
      [
        ["choose", "google"],
        ["choose", "adc"],
        ["line", ""],
        ["choose", "save"],
        ["confirm", true],
      ],
      {},
      { google: { keyFile: "/keys/old.json" } },
    );
    await h.run();
    assert.match(h.prompt.text, /gcloud auth application-default login --scopes=/);
    assert.match(h.prompt.text, /can block this sign-in/);
    assert.deepEqual(h.saved, [{}]);
    assert.deepEqual(h.calls, ["google-sites"]);
  });
});

test("IndexNow: a new key needs the file, and no output shows the key", async () => {
  await withCleanEnv(async () => {
    const h = harness([
      ["choose", "indexnow"],
      ["choose", "create"],
      ["line", "/tmp/site"],
      ["line", ""],
      ["line", "https://example.com/"],
      ["choose", "save"],
      ["confirm", true],
    ]);
    await h.run();
    assert.deepEqual(h.calls, ["write-file:/tmp/site", "indexnow-file"]);
    assert.deepEqual(h.saved[0], { indexnow: { key: INDEXNOW_KEY } });
    assertNoSecret(h.prompt.text, INDEXNOW_KEY);
  });
});

test("IndexNow: without a folder the new key is not saved", async () => {
  await withCleanEnv(async () => {
    const h = harness([
      ["choose", "indexnow"],
      ["choose", "create"],
      ["line", ""],
      ["choose", "save"],
      ["confirm", true],
    ]);
    await h.run();
    assert.deepEqual(h.saved, [{}]);
    assert.match(h.prompt.text, /did not create a key/);
  });
});

test("IndexNow: an existing key is checked, a bad key is refused, and a missing file keeps the key", async () => {
  await withCleanEnv(async () => {
    const bad = harness([
      ["choose", "indexnow"],
      ["choose", "existing"],
      ["secret", "short"],
      ["choose", "cancel"],
    ]);
    await bad.run();
    assert.match(bad.prompt.text, /8 to 128 letters, digits or -/);

    const missing = harness(
      [
        ["choose", "indexnow"],
        ["choose", "existing"],
        ["secret", INDEXNOW_KEY],
        ["line", "https://example.com/keys/key.txt"],
        ["line", "https://example.com/"],
        ["choose", "save"],
        ["confirm", true],
      ],
      { checkIndexNowKeyFile: async () => "missing" },
    );
    await missing.run();
    assert.match(missing.prompt.text, /not on the site yet\. The setup keeps the key/);
    assert.deepEqual(missing.saved[0]?.indexnow, {
      key: INDEXNOW_KEY,
      keyLocation: "https://example.com/keys/key.txt",
    });
    assertNoSecret(missing.prompt.text, INDEXNOW_KEY);
  });
});

test("Approvals: visibility and access need the typed word, and Cancel keeps earlier choices", async () => {
  await withCleanEnv(async () => {
    const wrongWord = harness([
      ["choose", "approvals"],
      ["checkbox", { access: true }],
      ["line", "yes"],
      ["choose", "save"],
      ["confirm", true],
    ]);
    await wrongWord.run();
    assert.equal(wrongWord.saved[0]?.approvals?.access, "ask");
    assert.match(wrongWord.prompt.text, /keeps "ask first" for access/);

    const cancelled = harness(
      [
        ["choose", "approvals"],
        ["checkbox", "cancel"],
        ["choose", "save"],
        ["confirm", true],
      ],
      {},
      { approvals: { submit: "run" } },
    );
    await cancelled.run();
    assert.deepEqual(cancelled.saved[0], { approvals: { submit: "run" } });
    assert.match(
      cancelled.prompt.text,
      /clients without approval dialogs|Clients without approval dialogs/i,
    );
  });
});

test("an environment variable shows in the summary and the menu text, never its value", async () => {
  await withCleanEnv(async () => {
    process.env.BING_WEBMASTER_API_KEY = "ENV-KEY-VALUE-123456";
    resetConfig({ bing: { apiKey: BING_KEY } });
    const h = harness(
      [
        ["choose", "save"],
        ["confirm", true],
      ],
      {},
      { bing: { apiKey: BING_KEY } },
    );
    await h.run();
    assert.match(
      h.prompt.text,
      /set by environment variable BING_WEBMASTER_API_KEY; the file value is not used/,
    );
    assertNoSecret(h.prompt.text, "ENV-KEY-VALUE-123456", BING_KEY);
  });
});

test("the real services: key file check, no overwrite, and a save with mode 600", () => {
  const services = createSetupServices();
  const dir = mkdtempSync(join(tmpdir(), "seo-mcp-setup-"));

  const good = join(dir, "sa.json");
  writeFileSync(good, JSON.stringify({ type: "service_account", client_email: "a@b.iam.test" }));
  assert.deepEqual(services.readServiceAccount(good), { email: "a@b.iam.test", path: good });

  const secretFile = join(dir, "other.json");
  writeFileSync(
    secretFile,
    JSON.stringify({ type: "authorized_user", client_secret: "TOPSECRET" }),
  );
  assert.throws(
    () => services.readServiceAccount(secretFile),
    (error: unknown) =>
      error instanceof Error && error.message === '"other.json" is not a service account key file.',
  );
  const broken = join(dir, "broken.json");
  writeFileSync(broken, '{"private_key": "TOPSECRET"');
  assert.throws(
    () => services.readServiceAccount(broken),
    (error: unknown) => error instanceof Error && !error.message.includes("TOPSECRET"),
  );

  assert.equal(services.writeIndexNowKeyFile(dir, "abcdef123456"), "written");
  assert.equal(readFileSync(join(dir, "abcdef123456.txt"), "utf8"), "abcdef123456");
  assert.equal(services.writeIndexNowKeyFile(dir, "abcdef123456"), "exists");
  assert.match(services.newIndexNowKey(), /^[0-9a-f]{32}$/);

  services.saveConfig({ bing: { apiKey: BING_KEY } });
  const path = configFilePath();
  assert.ok(path.startsWith(process.env.XDG_CONFIG_HOME ?? "never"));
  assert.deepEqual(readConfigFile(path), { bing: { apiKey: BING_KEY } });
  if (process.platform !== "win32") {
    assert.equal(statSync(path).mode & 0o777, 0o600);
  }
});

test("the IndexNow key file check compares the content, and the Bing key test lists sites", async () => {
  const originalFetch = globalThis.fetch;
  const urls: string[] = [];
  let body = INDEXNOW_KEY;
  let status = 200;
  globalThis.fetch = async (input) => {
    urls.push(String(input));
    if (String(input).includes("ssl.bing.com")) {
      return new Response(JSON.stringify({ d: [{ Url: "a" }, { Url: "b" }] }));
    }
    return new Response(body, { status });
  };
  try {
    const { checkIndexNowKeyFile } = await import("../build/providers/indexnow/probe.js");
    const { countBingSitesForKey } = await import("../build/providers/bing/auth.js");
    const check = { siteUrl: "https://example.com/blog/", key: INDEXNOW_KEY };
    assert.equal(await checkIndexNowKeyFile(check), "match");
    assert.equal(urls[0], `https://example.com/${INDEXNOW_KEY}.txt`);
    body = "other";
    assert.equal(await checkIndexNowKeyFile(check), "mismatch");
    status = 404;
    assert.equal(await checkIndexNowKeyFile(check), "missing");
    status = 200;
    body = INDEXNOW_KEY;
    await checkIndexNowKeyFile({ ...check, keyLocation: "https://example.com/k/key.txt" });
    assert.equal(urls.at(-1), "https://example.com/k/key.txt");
    await assert.rejects(
      checkIndexNowKeyFile({ ...check, siteUrl: "not a url" }),
      /full http\(s\)/,
    );
    assert.equal(await countBingSitesForKey("explicit-key"), 2);
    assert.match(urls.at(-1) ?? "", /GetUserSites\?apikey=explicit-key/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
