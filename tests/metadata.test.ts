import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SERVER_VERSION } from "../build/core/constants.js";

function readJson(file: string) {
  return JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), "utf8"));
}

test("server.json satisfies the MCP Registry rules and agrees with package.json", () => {
  const pkg = readJson("package.json");
  const server = readJson("server.json");
  const [npmPackage] = server.packages;

  assert.equal(server.name, pkg.mcpName);
  assert.equal(npmPackage.identifier, pkg.name);
  assert.ok(server.description.length <= 100, "the registry caps description at 100 characters");
  assert.deepEqual(
    [server.version, npmPackage.version, SERVER_VERSION],
    [pkg.version, pkg.version, pkg.version],
  );
});
