import test from "node:test";
import assert from "node:assert/strict";
import { parseCliArguments } from "../build/cli/args.js";
import { renderHelp } from "../build/cli/help.js";
import { EXIT_OK, EXIT_USAGE, runCli, type CliContext } from "../build/cli/run.js";
import { collectStatus, renderStatus } from "../build/cli/status.js";
import { resetConfig } from "../build/config/index.js";
import { SERVER_VERSION } from "../build/core/constants.js";

function makeContext(overrides: Partial<CliContext> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const calls: string[] = [];
  const context: CliContext = {
    stdinIsTerminal: true,
    anyEngineConfigured: () => false,
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    commands: {
      serve: async () => {
        calls.push("serve");
        return EXIT_OK;
      },
      status: async () => {
        calls.push("status");
        return EXIT_OK;
      },
      setup: async () => {
        calls.push("setup");
        return EXIT_OK;
      },
      install: async () => {
        calls.push("install");
        return EXIT_OK;
      },
    },
    ...overrides,
  };
  return { context, out, err, calls };
}

test("parseCliArguments reads commands and flags", () => {
  assert.deepEqual(parseCliArguments([]), { kind: "bare" });
  assert.deepEqual(parseCliArguments(["serve"]), { kind: "command", command: "serve" });
  assert.deepEqual(parseCliArguments(["status"]), { kind: "command", command: "status" });
  assert.deepEqual(parseCliArguments(["setup"]), { kind: "command", command: "setup" });
  assert.deepEqual(parseCliArguments(["--help"]), { kind: "help" });
  assert.deepEqual(parseCliArguments(["-h"]), { kind: "help" });
  assert.deepEqual(parseCliArguments(["-v"]), { kind: "version" });
  assert.deepEqual(parseCliArguments(["--version"]), { kind: "version" });
  assert.equal(parseCliArguments(["bogus"]).kind, "unknown");
  assert.equal(parseCliArguments(["serve", "extra"]).kind, "unknown");
  assert.equal(parseCliArguments(["--approve-all"]).kind, "unknown");
});

test("--help and --version print and exit with 0", async () => {
  const help = makeContext();
  assert.equal(await runCli(["--help"], help.context), EXIT_OK);
  assert.match(help.out.join("\n"), /Usage: seo-webmaster-mcp/);
  const version = makeContext();
  assert.equal(await runCli(["-v"], version.context), EXIT_OK);
  assert.deepEqual(version.out, [SERVER_VERSION]);
});

test("other input shows an error and the help text with exit code 2", async () => {
  const { context, err, calls } = makeContext();
  assert.equal(await runCli(["--allow-all"], context), EXIT_USAGE);
  assert.match(err.join("\n"), /Unknown input: --allow-all/);
  assert.match(err.join("\n"), /Usage:/);
  assert.deepEqual(calls, []);
});

test("no command: a pipe starts the server, a terminal shows the help text", async () => {
  const piped = makeContext({ stdinIsTerminal: false });
  assert.equal(await runCli([], piped.context), EXIT_OK);
  assert.deepEqual(piped.calls, ["serve"]);
  assert.deepEqual(piped.out, []);

  const terminal = makeContext({ stdinIsTerminal: true });
  assert.equal(await runCli([], terminal.context), EXIT_OK);
  assert.deepEqual(terminal.calls, []);
  assert.match(terminal.out.join("\n"), /Commands:/);
});

test("a command runs its handler", async () => {
  const { context, calls } = makeContext();
  await runCli(["status"], context);
  await runCli(["serve"], context);
  await runCli(["setup"], context);
  await runCli(["install"], context);
  assert.deepEqual(calls, ["status", "serve", "setup", "install"]);
});

test("no command on a terminal shows the help text, then offers the install", async () => {
  const offered: string[] = [];
  const { context, out } = makeContext({
    offerInstall: async () => {
      offered.push("offer");
      return EXIT_OK;
    },
  });
  assert.equal(await runCli([], context), EXIT_OK);
  assert.match(out.join("\n"), /Commands:/);
  assert.deepEqual(offered, ["offer"]);
});

test("the help text points to setup only when no engine has a key", () => {
  assert.match(renderHelp(false), /Run seo-webmaster-mcp setup to start\./);
  assert.ok(!renderHelp(true).includes("to start."));
});

test("status shows engines, approvals and the file path, and never a key", () => {
  const secret = "SECRET-BING-KEY-0001";
  const saved = process.env.BING_WEBMASTER_API_KEY;
  delete process.env.BING_WEBMASTER_API_KEY;
  resetConfig({ bing: { apiKey: secret }, approvals: { submit: "run" } });
  try {
    const text = renderStatus(collectStatus());
    assert.ok(!text.includes(secret));
    assert.match(text, /Bing Webmaster Tools\s+configured\s+set in the configuration file/);
    assert.match(text, /Submit URLs and sitemaps\s+run without asking/);
    assert.match(text, /Change visibility\s+ask first/);
    assert.match(text, /Configuration file: .*config\.json/);
  } finally {
    resetConfig();
    if (saved !== undefined) {
      process.env.BING_WEBMASTER_API_KEY = saved;
    }
  }
});

test("status shows the environment priority", () => {
  const saved = process.env.BING_WEBMASTER_API_KEY;
  process.env.BING_WEBMASTER_API_KEY = "env-key-value";
  resetConfig({ bing: { apiKey: "file-key-value" } });
  try {
    const text = renderStatus(collectStatus());
    assert.match(
      text,
      /set by environment variable BING_WEBMASTER_API_KEY; the file value is not used/,
    );
    assert.ok(!text.includes("env-key-value") && !text.includes("file-key-value"));
  } finally {
    resetConfig();
    if (saved === undefined) {
      delete process.env.BING_WEBMASTER_API_KEY;
    } else {
      process.env.BING_WEBMASTER_API_KEY = saved;
    }
  }
});
