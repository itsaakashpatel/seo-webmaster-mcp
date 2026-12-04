import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { BING_WRITE_TOOLS } from "../build/tools/bing/index.js";
import { registerAllTools } from "../build/tools/index.js";

const SITE = "https://example.com/";
const URL_ON_SITE = "https://example.com/page";
const CONFIRMED = { siteUrl: SITE, confirmSiteUrl: SITE };

const SAMPLE: Record<string, unknown> = {
  ...CONFIRMED,
  url: URL_ON_SITE,
  urls: [URL_ON_SITE],
  feedUrl: URL_ON_SITE,
  sourceUrl: URL_ON_SITE,
  targetUrl: "https://new.example.org/",
  delegatedUrl: URL_ON_SITE,
  searchUrl: URL_ON_SITE,
  deepLinkUrl: URL_ON_SITE,
  algoUrl: URL_ON_SITE,
  deepLink: URL_ON_SITE,
  masterUrl: "https://social.example.org/me",
  userEmail: "user@example.com",
  authenticationCode: "SECRETCODE",
  isAdministrator: false,
  isReadOnly: true,
  moveScope: "domain",
  moveType: "global",
  date: "2026-01-02",
  httpMessage: "aGk=",
  structuredData: "",
  dynamicServing: "mobile",
  crawlBoostEnabled: true,
  market: "en-US",
  entityType: "page",
  requestType: "cacheOnly",
  countryCode: "us",
  settingsType: "domain",
  weight: "high",
  reason: "other",
  parameter: "utm_source",
  enabled: false,
};

const READS: Record<string, unknown> = {
  GetSiteRoles: [{ __type: "SiteRoles:#x", Email: "user@example.com", Site: URL_ON_SITE, Role: 1 }],
  GetCrawlSettings: {
    CrawlBoostAvailable: true,
    CrawlBoostEnabled: false,
    CrawlRate: Array.from({ length: 24 }, () => 5),
  },
};

interface Sent {
  method: string;
  body: Record<string, unknown>;
}

type Reply = (method: string) => Response;

const accept: Reply = (method) => new Response(JSON.stringify({ d: READS[method] ?? null }));

/** Calls one tool with a stubbed Bing. Returns the result and every `POST` that was sent. */
async function callWrite(name: string, args: Record<string, unknown>, reply: Reply = accept) {
  const originalKey = process.env.BING_WEBMASTER_API_KEY;
  const originalFetch = globalThis.fetch;
  const posts: Sent[] = [];
  process.env.BING_WEBMASTER_API_KEY = "dummy-key-for-test";
  globalThis.fetch = async (input, init) => {
    const method = new URL(String(input)).pathname.split("/").at(-1) ?? "";
    if (init?.method === "POST") {
      posts.push({ method, body: JSON.parse(String(init.body)) });
    }
    return reply(method);
  };
  try {
    const server = new McpServer({ name: "test", version: "1.0.0" });
    registerAllTools(server);
    const client = new Client({ name: "test", version: "1.0.0" });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    const result = await client.callTool({ name, arguments: args });
    return { result, posts, text: JSON.stringify(result.content) };
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) {
      delete process.env.BING_WEBMASTER_API_KEY;
    } else {
      process.env.BING_WEBMASTER_API_KEY = originalKey;
    }
  }
}

function argsFor(inputs: object, kind: string): Record<string, unknown> {
  const keys = [...Object.keys(inputs), ...(kind === "change" ? ["confirmSiteUrl"] : [])];
  return Object.fromEntries(keys.filter((key) => key in SAMPLE).map((key) => [key, SAMPLE[key]]));
}

test("there are 26 write tools: 8 that add and 18 that change or remove", () => {
  assert.equal(BING_WRITE_TOOLS.length, 26);
  assert.equal(BING_WRITE_TOOLS.filter((tool) => tool.kind === "add").length, 8);
  for (const tool of BING_WRITE_TOOLS) {
    assert.match(tool.name, /^bing_(add|remove|update|set|submit|verify|fetch)(_[a-z]+)+$/);
  }
});

test("every write tool sends one POST to its method", async () => {
  for (const tool of BING_WRITE_TOOLS) {
    // oxlint-disable-next-line no-await-in-loop -- each call replaces the global stub.
    const { result, posts, text } = await callWrite(tool.name, argsFor(tool.inputs, tool.kind));
    assert.ok(!result.isError, `${tool.name}: ${text}`);
    assert.deepEqual(
      posts.map((post) => post.method),
      [tool.method],
      tool.name,
    );
    assert.equal(posts[0]?.body.siteUrl, SITE, tool.name);
    assert.ok(!("confirmSiteUrl" in (posts[0]?.body ?? {})), tool.name);
  }
});

test("a change tool with a wrong confirmation sends nothing", async () => {
  const { result, posts, text } = await callWrite("bing_remove_site", {
    siteUrl: SITE,
    confirmSiteUrl: "https://other.example/",
  });
  assert.equal(result.isError, true);
  assert.match(text, /confirmSiteUrl must be equal to siteUrl/);
  assert.equal(posts.length, 0);
});

test("a URL of another site is rejected before any request", async () => {
  const { text, posts } = await callWrite("bing_submit_url", {
    siteUrl: SITE,
    url: "https://example.com.attacker.test/x",
  });
  assert.match(text, /do not belong to the site/);
  assert.equal(posts.length, 0);
});

test("a full removal of the site root needs a second confirmation", async () => {
  const args = { ...CONFIRMED, url: SITE, entityType: "directory", requestType: "fullRemoval" };
  const refused = await callWrite("bing_add_blocked_url", args);
  assert.match(refused.text, /confirmFullSiteRemoval/);
  assert.equal(refused.posts.length, 0);
  const allowed = await callWrite("bing_add_blocked_url", {
    ...args,
    confirmFullSiteRemoval: true,
  });
  const blocked = allowed.posts[0]?.body.blockedUrl as Record<string, unknown>;
  // oxlint-disable-next-line no-underscore-dangle -- the Bing wire format uses `__type`.
  assert.equal(blocked.__type, "BlockedUrl:#Microsoft.Bing.Webmaster.Api");
  assert.equal(blocked.EntityType, 1);
  assert.equal(blocked.RequestType, 1);
  assert.match(String(blocked.Date), /^\/Date\(\d+\+0000\)\/$/);
});

test("a role cannot be both administrator and read only", async () => {
  const { text, posts } = await callWrite("bing_add_site_role", {
    ...argsFor({ delegatedUrl: 1, userEmail: 1, authenticationCode: 1 }, "change"),
    siteUrl: SITE,
    isAdministrator: true,
    isReadOnly: true,
  });
  assert.match(text, /cannot both be true/);
  assert.equal(posts.length, 0);
});

test("the authentication code is not in the result or in an error", async () => {
  const tool = BING_WRITE_TOOLS.find((candidate) => candidate.name === "bing_add_site_role");
  const args = argsFor(tool?.inputs ?? {}, "change");
  const ok = await callWrite("bing_add_site_role", args);
  assert.ok(!JSON.stringify(ok.result).includes("SECRETCODE"));
  const failed = await callWrite(
    "bing_add_site_role",
    args,
    () => new Response("bad code SECRETCODE", { status: 400 }),
  );
  assert.ok(!failed.text.includes("SECRETCODE"));
  assert.ok(!failed.text.includes("unknown"));
});

test("a write without an answer says that the result is unknown and is not retried", async () => {
  const { text, posts } = await callWrite("bing_verify_site", { siteUrl: SITE }, () => {
    throw new Error("timeout");
  });
  assert.match(text, /result of this write is unknown/);
  assert.equal(posts.length, 1);
});

test("update crawl settings keeps the values that the user did not give", async () => {
  const { posts, result } = await callWrite("bing_update_crawl_settings", {
    ...CONFIRMED,
    crawlBoostEnabled: true,
  });
  const settings = posts[0]?.body.crawlSettings as Record<string, unknown>;
  assert.equal(settings.CrawlBoostEnabled, true);
  assert.equal(settings.CrawlBoostAvailable, true);
  assert.equal((settings.CrawlRate as number[]).length, 24);
  const data = result.structuredContent as { before: { crawlBoostEnabled: boolean } };
  assert.equal(data.before.crawlBoostEnabled, false);
});

test("remove site role sends the role object that Bing returned", async () => {
  const { posts } = await callWrite("bing_remove_site_role", {
    ...CONFIRMED,
    userEmail: "USER@example.com",
  });
  assert.deepEqual(posts[0]?.body.siteRole, (READS.GetSiteRoles as unknown[])[0]);
  const missing = await callWrite("bing_remove_site_role", {
    ...CONFIRMED,
    userEmail: "nobody@example.com",
  });
  assert.match(missing.text, /No role matches/);
  assert.equal(missing.posts.length, 0);
});
