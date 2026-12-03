import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ConfigError, readConfigFile, writeConfigFile } from "../build/config/file.js";
import {
  describeSource,
  getApprovalChoice,
  getSetting,
  resetConfig,
  resolveSetting,
} from "../build/config/index.js";
import { configFilePath } from "../build/config/paths.js";

const SECRET = "SECRET-KEY-VALUE-123";

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), "seo-mcp-config-"));
}

function withEnv<T>(values: Record<string, string | undefined>, action: () => T): T {
  const saved = Object.keys(values).map((name) => [name, process.env[name]] as const);
  for (const [name, value] of Object.entries(values)) {
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }
  try {
    return action();
  } finally {
    for (const [name, value] of saved) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
    resetConfig();
  }
}

test("the file location follows XDG, then the home folder, then APPDATA on Windows", () => {
  const home = "/home/user";
  assert.equal(
    configFilePath({ env: { XDG_CONFIG_HOME: "/x" }, platform: "linux", home }),
    "/x/seo-webmaster-mcp/config.json",
  );
  assert.equal(
    configFilePath({ env: {}, platform: "darwin", home }),
    "/home/user/.config/seo-webmaster-mcp/config.json",
  );
  assert.equal(
    configFilePath({ env: { XDG_CONFIG_HOME: "" }, platform: "linux", home }),
    "/home/user/.config/seo-webmaster-mcp/config.json",
  );
  assert.match(
    configFilePath({ env: { APPDATA: "C:\\Roaming" }, platform: "win32", home }),
    /seo-webmaster-mcp.config\.json$/,
  );
});

test(
  "a write uses mode 600 for the file, mode 700 for the folder, and leaves no temporary file",
  {
    skip: process.platform === "win32",
  },
  () => {
    const path = join(tempDir(), "nested", "seo-webmaster-mcp", "config.json");
    writeConfigFile(path, { bing: { apiKey: SECRET } });
    writeConfigFile(path, { bing: { apiKey: SECRET }, approvals: { submit: "run" } });
    assert.equal(statSync(path).mode & 0o777, 0o600);
    assert.equal(statSync(join(path, "..")).mode & 0o777, 0o700);
    assert.deepEqual(readdirSync(join(path, "..")), ["config.json"]);
    assert.deepEqual(readConfigFile(path), {
      bing: { apiKey: SECRET },
      approvals: { submit: "run" },
    });
  },
);

test("a missing file gives an empty configuration", () => {
  assert.deepEqual(readConfigFile(join(tempDir(), "none.json")), {});
});

test("a file that is not valid stops with a message that shows no content", () => {
  const dir = tempDir();
  const broken = join(dir, "broken.json");
  writeFileSync(broken, `{"bing": {"apiKey": "${SECRET}" `);
  const wrongType = join(dir, "wrong.json");
  writeFileSync(wrongType, JSON.stringify({ bing: { apiKey: 42, note: SECRET } }));
  const notObject = join(dir, "array.json");
  writeFileSync(notObject, JSON.stringify([SECRET]));
  for (const path of [broken, wrongType, notObject]) {
    assert.throws(
      () => readConfigFile(path),
      (error: unknown) =>
        error instanceof ConfigError &&
        error.message.includes("is not valid") &&
        !error.message.includes(SECRET),
    );
  }
});

test("an environment variable has priority over the file", () => {
  withEnv({ BING_WEBMASTER_API_KEY: "from-env", INDEXNOW_KEY: undefined }, () => {
    resetConfig({ bing: { apiKey: "from-file" }, indexnow: { key: "file-index-key" } });
    const bing = resolveSetting("bingApiKey");
    assert.equal(bing.value, "from-env");
    assert.equal(bing.source, "environment");
    assert.equal(
      describeSource(bing),
      "set by environment variable BING_WEBMASTER_API_KEY; the file value is not used",
    );
    assert.equal(getSetting("indexNowKey"), "file-index-key");
    assert.equal(describeSource(resolveSetting("indexNowKey")), "set in the configuration file");
    assert.equal(describeSource(resolveSetting("googleKeyFile")), "not set");
  });
});

test("an empty environment variable counts as not set", () => {
  withEnv({ BING_WEBMASTER_API_KEY: "  " }, () => {
    resetConfig({ bing: { apiKey: "from-file" } });
    assert.equal(getSetting("bingApiKey"), "from-file");
  });
});

test("approval choices come only from the file, and the default is to ask", () => {
  withEnv({ SEO_WEBMASTER_APPROVALS: "run", APPROVALS: "run" }, () => {
    resetConfig({ approvals: { submit: "run" } });
    assert.equal(getApprovalChoice("submit"), "run");
    assert.equal(getApprovalChoice("visibility"), "ask");
    assert.equal(getApprovalChoice("access"), "ask");
  });
});
