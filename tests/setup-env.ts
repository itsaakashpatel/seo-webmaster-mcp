// Runs before every test file. It keeps the tests away from the real configuration file.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.XDG_CONFIG_HOME = mkdtempSync(join(tmpdir(), "seo-mcp-test-config-"));
process.env.APPDATA = process.env.XDG_CONFIG_HOME;
