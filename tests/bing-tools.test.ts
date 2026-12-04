import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { BING_READ_TOOLS } from "../build/tools/bing/index.js";
import { registerAllTools } from "../build/tools/index.js";

const FIXTURES: Record<string, unknown> = JSON.parse(
  readFileSync(new URL("./fixtures/bing-responses.json", import.meta.url), "utf8"),
);

// Version 1.0 names. All later names must follow the naming rules.
const V1_TOOLS = [
  "engine_status",
  "list_sites",
  "search_analytics",
  "inspect_url",
  "list_sitemaps",
  "get_sitemap",
  "submit_urls_indexnow",
  "submit_urls_google",
];

const SAMPLE_ARGS: Record<string, unknown> = {
  siteUrl: "https://example.com/",
  url: "https://example.com/page",
  pageUrl: "https://example.com/page",
  feedUrl: "https://example.com/sitemap.xml",
  query: "example query",
  country: "us",
  language: "en-US",
  startDate: "2026-01-01",
  endDate: "2026-01-31",
};

async function connect(): Promise<Client> {
  const server = new McpServer({ name: "test", version: "1.0.0" });
  // The server lists the Bing tools only when Bing has a key at the start.
  const originalKey = process.env.BING_WEBMASTER_API_KEY;
  process.env.BING_WEBMASTER_API_KEY = "dummy-key-for-test";
  try {
    registerAllTools(server);
  } finally {
    if (originalKey === undefined) {
      delete process.env.BING_WEBMASTER_API_KEY;
    } else {
      process.env.BING_WEBMASTER_API_KEY = originalKey;
    }
  }
  const client = new Client({ name: "test", version: "1.0.0" });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return client;
}

interface Seen {
  url: URL;
  init?: RequestInit;
}

async function withBingFixtures(run: (seen: Seen[]) => Promise<void>): Promise<void> {
  const originalKey = process.env.BING_WEBMASTER_API_KEY;
  const originalFetch = globalThis.fetch;
  const seen: Seen[] = [];
  process.env.BING_WEBMASTER_API_KEY = "dummy-key-for-test";
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    seen.push({ url, init });
    return new Response(JSON.stringify({ d: FIXTURES[url.pathname.split("/").at(-1) ?? ""] }));
  };
  try {
    await run(seen);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) {
      delete process.env.BING_WEBMASTER_API_KEY;
    } else {
      process.env.BING_WEBMASTER_API_KEY = originalKey;
    }
  }
}

function argsFor(inputs: object): Record<string, unknown> {
  return Object.fromEntries(
    Object.keys(inputs)
      .filter((key) => key in SAMPLE_ARGS)
      .map((key) => [key, SAMPLE_ARGS[key]]),
  );
}

test("the server lists every Bing read tool, with names and annotations that follow the rules", async () => {
  const { tools } = await (await connect()).listTools();
  const names = new Set(BING_READ_TOOLS.map((tool) => tool.name));
  const added = tools.filter((tool) => names.has(tool.name));
  assert.equal(added.length, 35);
  // Every tool after version 1.0 follows `verb_noun` or `bing_verb_noun`.
  const verbs = /^(bing_)?(get|find|add|remove|update|set|submit|verify|fetch)_[a-z_]+$/;
  assert.ok(tools.every((t) => V1_TOOLS.includes(t.name) || verbs.test(t.name)));
  assert.equal(tools.length, 74);
  assert.ok(JSON.stringify(tools).length <= 110_000, "tools/list is over its size budget");
  for (const tool of added) {
    assert.match(tool.name, /^bing_get_[a-z]+(_[a-z]+)*$/);
    assert.ok(tool.title && tool.description && tool.outputSchema, tool.name);
    assert.equal(tool.annotations?.readOnlyHint, true, tool.name);
    for (const input of Object.keys(tool.inputSchema.properties ?? {})) {
      assert.match(input, /^[a-z][A-Za-z]*$/, `${tool.name}.${input}`);
    }
  }
});

test("every Bing read tool calls its method and returns valid structured content", async () => {
  const client = await connect();
  await withBingFixtures(async (seen) => {
    // The calls run one by one, so each request belongs to its tool.
    for (const tool of BING_READ_TOOLS) {
      // oxlint-disable-next-line no-await-in-loop -- each assertion reads the last request.
      const result = await client.callTool({ name: tool.name, arguments: argsFor(tool.inputs) });
      assert.ok(!result.isError, `${tool.name}: ${JSON.stringify(result.content)}`);
      assert.ok(result.structuredContent, tool.name);
      assert.ok(seen.at(-1)?.url.pathname.endsWith(`/${tool.method}`), tool.name);
      assert.match(JSON.stringify(result.content), /Untrusted web data/);
    }
  });
});

test("inputs go to Bing under the names that Bing expects", async () => {
  const client = await connect();
  await withBingFixtures(async (seen) => {
    await client.callTool({
      name: "bing_get_url_links",
      arguments: { siteUrl: SAMPLE_ARGS.siteUrl, url: SAMPLE_ARGS.url },
    });
    const links = seen.at(-1)?.url.searchParams;
    assert.equal(links?.get("link"), SAMPLE_ARGS.url);
    assert.equal(links?.get("page"), "0");

    await client.callTool({
      name: "bing_get_children_url_info",
      arguments: { siteUrl: SAMPLE_ARGS.siteUrl, url: SAMPLE_ARGS.url, httpCode: "4xx" },
    });
    const body = JSON.parse(String(seen.at(-1)?.init?.body));
    assert.equal(seen.at(-1)?.init?.method, "POST");
    assert.equal(body.filterProperties.HttpCodeFilters, 16);
    assert.equal(body.filterProperties.CrawlDateFilter, 0);
  });
});

test("a list tool returns one page and the next offset", async () => {
  const client = await connect();
  await withBingFixtures(async () => {
    const result = await client.callTool({
      name: "bing_get_query_stats",
      arguments: { siteUrl: SAMPLE_ARGS.siteUrl, limit: 1 },
    });
    const data = result.structuredContent as {
      items: unknown[];
      total: number;
      nextOffset: number;
    };
    assert.equal(data.items.length, 1);
    assert.equal(data.total, 2);
    assert.equal(data.nextOffset, 1);
  });
});

test("a keyword tool rejects a date range in the wrong order", async () => {
  const client = await connect();
  const result = await client.callTool({
    name: "bing_get_keyword",
    arguments: {
      ...argsFor({ query: 1, country: 1, language: 1 }),
      startDate: "2026-02-01",
      endDate: "2026-01-01",
    },
  });
  assert.equal(result.isError, true);
  assert.match(JSON.stringify(result.content), /Error in bing_get_keyword: .*after endDate/);
});

test("a tool that Bing pages returns the rows of that result page", async () => {
  const client = await connect();
  await withBingFixtures(async () => {
    for (const name of ["bing_get_children_url_info", "bing_get_children_url_traffic_info"]) {
      // oxlint-disable-next-line no-await-in-loop -- two short calls, checked one by one.
      const result = await client.callTool({ name, arguments: argsFor({ siteUrl: 1, url: 1 }) });
      const data = result.structuredContent as { items: unknown[]; resultPage: number };
      assert.equal(data.items.length, 1, name);
      assert.equal(data.resultPage, 0, name);
    }
  });
});
