import test from "node:test";
import assert from "node:assert/strict";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  configPathOf,
  findClients,
  type InstallEnv,
  type RunResult,
} from "../build/cli/install/clients.js";
import { resolveServerCommand, type CommandContext } from "../build/cli/install/command.js";
import { offerInstall, runInstall, type InstallContext } from "../build/cli/install/flow.js";
import { InstallFileError, planJsonInstall } from "../build/cli/install/json-config.js";
import { ScriptedPrompter, type Answer } from "./scripted-prompter.ts";

const NPX = { command: "npx", args: ["-y", "@itsaakashpatel/seo-webmaster-mcp"] };

/** Every test uses a temporary home folder. No test touches the real client files. */
function tempHome(): string {
  return mkdtempSync(join(tmpdir(), "seo-mcp-install-"));
}

interface Setup {
  home: string;
  calls: string[][];
  install: InstallEnv;
}

function setup(options: { claude?: "none" | "new" | "known" } = {}): Setup {
  const home = tempHome();
  const calls: string[][] = [];
  const run = async (file: string, args: readonly string[]): Promise<RunResult> => {
    calls.push([file, ...args]);
    if (file !== "claude" || options.claude === undefined || options.claude === "none") {
      throw new Error("spawn claude ENOENT");
    }
    if (args[0] === "mcp" && args[1] === "get") {
      return { code: options.claude === "known" ? 0 : 1, output: "" };
    }
    return { code: 0, output: "" };
  };
  return { home, calls, install: { platform: "darwin", home, env: {}, run } };
}

function context(s: Setup, answers: Answer[]): InstallContext & { prompt: ScriptedPrompter } {
  return { prompt: new ScriptedPrompter(answers), install: s.install, command: NPX };
}

function desktopPath(s: Setup): string {
  const path = configPathOf("claude-desktop", s.install);
  assert.ok(path);
  mkdirSync(join(path, ".."), { recursive: true });
  return path;
}

test("npx detection: an _npx path or npm_execpath gives the npx form, never a cache path", () => {
  const base: CommandContext = {
    scriptPath: "/home/u/.npm/_npx/abc123/node_modules/.bin/seo-webmaster-mcp",
    execPath: "/usr/bin/node",
    platform: "linux",
    env: {},
  };
  assert.deepEqual(resolveServerCommand(base), NPX);
  assert.deepEqual(
    resolveServerCommand({
      ...base,
      scriptPath: "/usr/local/bin/seo-webmaster-mcp",
      env: { npm_execpath: "/x/npm-cli.js" },
    }),
    NPX,
  );
  assert.deepEqual(resolveServerCommand({ ...base, scriptPath: undefined }), NPX);
  const dir = tempHome();
  const script = join(dir, "seo-webmaster-mcp");
  writeFileSync(script, "#!/usr/bin/env node\n");
  const installed = resolveServerCommand({ ...base, scriptPath: script });
  assert.equal(installed.command.endsWith("seo-webmaster-mcp"), true);
  assert.deepEqual(installed.args, []);
  assert.ok(!JSON.stringify(installed).includes("_npx"));
  const windows = resolveServerCommand({ ...base, scriptPath: script, platform: "win32" });
  assert.equal(windows.command, "/usr/bin/node");
  assert.equal(windows.args.length, 1);
});

test("clients are found by their folders, and Claude Code by its command", async () => {
  const s = setup();
  assert.deepEqual(await findClients(s.install), []);
  mkdirSync(join(s.home, ".cursor"));
  desktopPath(s);
  assert.deepEqual(await findClients(s.install), ["claude-desktop", "cursor"]);
  const withClaude = setup({ claude: "new" });
  assert.deepEqual(await findClients(withClaude.install), ["claude-code"]);
});

test("planJsonInstall keeps other entries, adds one entry, and has no key", () => {
  const dir = tempHome();
  const path = join(dir, "mcp.json");
  writeFileSync(
    path,
    JSON.stringify({ theme: "dark", mcpServers: { other: { command: "x", args: ["1"] } } }),
  );
  const plan = planJsonInstall(path, NPX);
  assert.equal(plan.kind, "change");
  const next = plan.kind === "change" ? JSON.parse(plan.next) : undefined;
  assert.deepEqual(next, {
    theme: "dark",
    mcpServers: {
      other: { command: "x", args: ["1"] },
      "seo-webmaster": { command: "npx", args: ["-y", "@itsaakashpatel/seo-webmaster-mcp"] },
    },
  });
  assert.ok(!JSON.stringify(next["mcpServers"]["seo-webmaster"]).includes("env"));
  assert.deepEqual(planJsonInstall(join(dir, "missing.json"), NPX).kind, "change");
});

test("planJsonInstall says already when the entry exists", () => {
  const path = join(tempHome(), "mcp.json");
  writeFileSync(path, JSON.stringify({ mcpServers: { "seo-webmaster": { command: "x" } } }));
  assert.deepEqual(planJsonInstall(path, NPX), { kind: "already" });
});

test("a JSON file that is not valid changes nothing and shows no content", () => {
  const dir = tempHome();
  for (const [name, content] of [
    ["broken.json", '{"token": "TOPSECRET" '],
    ["array.json", '["TOPSECRET"]'],
    ["servers.json", '{"mcpServers": "TOPSECRET"}'],
  ] as const) {
    const path = join(dir, name);
    writeFileSync(path, content);
    assert.throws(
      () => planJsonInstall(path, NPX),
      (error: unknown) =>
        error instanceof InstallFileError &&
        error.message.includes("The install changed nothing") &&
        !error.message.includes("TOPSECRET"),
    );
    assert.equal(readFileSync(path, "utf8"), content);
  }
});

test("Claude Desktop: the user must answer y, the backup holds the old file, other entries stay", async () => {
  const s = setup();
  const path = desktopPath(s);
  const original = JSON.stringify({ mcpServers: { other: { command: "x" } } });
  writeFileSync(path, original);
  chmodSync(path, 0o640);

  const declined = context(s, [
    ["choose", "claude-desktop"],
    ["confirm", false],
  ]);
  assert.equal(await runInstall(declined), 0);
  assert.equal(readFileSync(path, "utf8"), original);
  assert.equal(readdirSync(join(path, "..")).length, 1);
  assert.match(declined.prompt.text, /Quit Claude Desktop/);
  assert.match(declined.prompt.text, /npx -y @itsaakashpatel\/seo-webmaster-mcp/);

  const accepted = context(s, [
    ["choose", "claude-desktop"],
    ["confirm", true],
  ]);
  assert.equal(await runInstall(accepted), 0);
  const files = readdirSync(join(path, ".."));
  const backup = files.find((name) => name.includes(".backup-"));
  assert.ok(backup);
  assert.equal(readFileSync(join(path, "..", backup), "utf8"), original);
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(path, "utf8")).mcpServers), [
    "other",
    "seo-webmaster",
  ]);
  assert.equal(statSync(path).mode & 0o777, 0o640);
  assert.ok(!files.some((name) => name.endsWith(".tmp")));

  const again = context(s, [["choose", "claude-desktop"]]);
  assert.equal(await runInstall(again), 0);
  assert.match(again.prompt.text, /already in Claude Desktop/);
});

test("Cursor: a missing file is created, and an invalid file stops the install", async () => {
  const s = setup();
  mkdirSync(join(s.home, ".cursor"));
  const created = context(s, [
    ["choose", "cursor"],
    ["confirm", true],
  ]);
  assert.equal(await runInstall(created), 0);
  const file = join(s.home, ".cursor", "mcp.json");
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")).mcpServers["seo-webmaster"], NPX);

  const broken = setup();
  mkdirSync(join(broken.home, ".cursor"));
  const brokenFile = join(broken.home, ".cursor", "mcp.json");
  writeFileSync(brokenFile, "{ nope");
  const failed = context(broken, [["choose", "cursor"]]);
  assert.equal(await runInstall(failed), 1);
  assert.match(failed.prompt.text, /not valid JSON/);
  assert.equal(readFileSync(brokenFile, "utf8"), "{ nope");
});

test("Claude Code: runs claude mcp add with user scope only after y", async () => {
  const declined = setup({ claude: "new" });
  assert.equal(
    await runInstall(
      context(declined, [
        ["choose", "claude-code"],
        ["confirm", false],
      ]),
    ),
    0,
  );
  assert.ok(!declined.calls.some((call) => call.includes("add")));

  const s = setup({ claude: "new" });
  const accepted = context(s, [
    ["choose", "claude-code"],
    ["confirm", true],
  ]);
  assert.equal(await runInstall(accepted), 0);
  assert.deepEqual(s.calls.at(-1), [
    "claude",
    "mcp",
    "add",
    "--scope",
    "user",
    "seo-webmaster",
    "--",
    "npx",
    "-y",
    "@itsaakashpatel/seo-webmaster-mcp",
  ]);
  assert.match(accepted.prompt.text, /claude mcp add --scope user seo-webmaster -- npx -y/);

  const known = setup({ claude: "known" });
  const already = context(known, [["choose", "claude-code"]]);
  assert.equal(await runInstall(already), 0);
  assert.ok(!known.calls.some((call) => call.includes("add")));
});

test("with no client found, the install says so and exits with 1", async () => {
  const s = setup();
  const ctx = context(s, []);
  assert.equal(await runInstall(ctx), 1);
  assert.match(ctx.prompt.text, /found no supported client/);
});

test("the offer asks only when no found client has the server", async () => {
  const none = setup({ claude: "new" });
  const asked = context(none, [["confirm", false]]);
  assert.equal(await offerInstall(asked), 0);
  assert.match(asked.prompt.text, /Add this server to a client now\?/);

  const known = setup({ claude: "known" });
  const silent = context(known, []);
  assert.equal(await offerInstall(silent), 0);
  assert.equal(silent.prompt.output.length, 0);

  const noClients = setup();
  assert.equal(await offerInstall(context(noClients, [])), 0);
});
