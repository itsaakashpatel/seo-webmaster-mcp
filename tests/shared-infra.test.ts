import test from "node:test";
import assert from "node:assert/strict";
import { createRateLimiter } from "../build/core/rate-limit.js";
import { redactSecret } from "../build/core/secrets.js";
import { isToolEnabled, parseToolConfig } from "../build/core/toolsets.js";
import { sanitizeValue } from "../build/core/untrusted.js";
import { okStructured } from "../build/core/responses.js";
import { toPlainRecord } from "../build/providers/bing/records.js";
import { bingGet, bingPost } from "../build/providers/bing/auth.js";

async function withStubbedBing(stub: typeof fetch, run: () => Promise<void>): Promise<void> {
  const originalKey = process.env.BING_WEBMASTER_API_KEY;
  const originalFetch = globalThis.fetch;
  process.env.BING_WEBMASTER_API_KEY = "secret/key+1";
  globalThis.fetch = stub;
  try {
    await run();
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) {
      delete process.env.BING_WEBMASTER_API_KEY;
    } else {
      process.env.BING_WEBMASTER_API_KEY = originalKey;
    }
  }
}

test("redactSecret removes the raw and the URL-encoded secret", () => {
  const text = "a secret/key+1 b secret%2Fkey%2B1 c";
  assert.equal(redactSecret(text, "secret/key+1"), "a [redacted] b [redacted] c");
});

test("a Bing error that repeats the request URL does not show the key", async () => {
  await withStubbedBing(
    async (input) => new Response(`bad request ${String(input)}`, { status: 500 }),
    async () => {
      await assert.rejects(bingGet("GetUserSites"), (err: Error) => {
        assert.ok(!err.message.includes("secret"));
        assert.match(err.message, /500[\s\S]*\[redacted\]/);
        return true;
      });
    },
  );
});

test("bingPost sends a JSON body, with the key only in the query", async () => {
  let seen: { url: string; init?: RequestInit } = { url: "" };
  await withStubbedBing(
    async (input, init) => {
      seen = { url: String(input), init };
      return new Response(JSON.stringify({ d: null }));
    },
    async () => {
      await bingPost("AddSite", { siteUrl: "https://example.com/" });
    },
  );
  assert.equal(seen.init?.method, "POST");
  assert.equal(seen.init?.body, '{"siteUrl":"https://example.com/"}');
  assert.match(seen.url, /AddSite\?apikey=/);
  assert.equal(new Headers(seen.init?.headers).get("content-type"), "application/json");
});

test("toPlainRecord renames fields, drops __type, converts dates and names numbers", () => {
  const record = toPlainRecord(
    {
      __type: "X:#Microsoft",
      Url: "https://example.com/",
      Code2xx: 3,
      Date: "/Date(1690000000000-0700)/",
      Role: 1,
      Reason: 9,
      Issues: 4 | 8 | 1024,
      Missing: null,
    },
    {
      enums: { role: ["administrator", "readOnly"], reason: ["none"] },
      flags: { issues: { 4: "code4xx", 8: "code5xx" } },
    },
  );
  assert.deepEqual(record, {
    url: "https://example.com/",
    code2xx: 3,
    date: "2023-07-22T04:26:40.000Z",
    role: "readOnly",
    reason: "unknown(9)",
    issues: ["code4xx", "code5xx", "unknown(1024)"],
    missing: null,
  });
});

test("sanitizeValue removes control characters and cuts long strings at any depth", () => {
  const clean = sanitizeValue(
    { rows: [{ query: "a\u0000b\u001bc", document: "x".repeat(10) }], n: 1 },
    { maxLength: 4 },
  );
  assert.deepEqual(clean, { rows: [{ query: "abc", document: "xxxx…(cut)" }], n: 1 });
});

test("parseToolConfig applies the defaults and ignores case and spaces", () => {
  const defaults = parseToolConfig({});
  assert.deepEqual([...defaults.areas], ["traffic", "crawl", "links", "url_info"]);
  assert.equal(defaults.writes, "off");
  const custom = parseToolConfig({ toolsets: " Sites , CRAWL ", writes: " Add " });
  assert.deepEqual([...custom.areas], ["sites", "crawl"]);
  assert.equal(custom.writes, "add");
  assert.equal(parseToolConfig({ toolsets: "all" }).areas.size, 11);
});

test("parseToolConfig names the variable and the value that it rejects", () => {
  assert.throws(() => parseToolConfig({ toolsets: "crawl,nope" }), /TOOLSETS.*"nope"/);
  assert.throws(() => parseToolConfig({ writes: "true" }), /WRITES.*"true"/);
});

test("isToolEnabled checks the area and the write level", () => {
  const config = parseToolConfig({ toolsets: "sites", writes: "add" });
  assert.equal(isToolEnabled(config, "sites", "read"), true);
  assert.equal(isToolEnabled(config, "sites", "add"), true);
  assert.equal(isToolEnabled(config, "sites", "change"), false);
  assert.equal(isToolEnabled(config, "crawl", "read"), false);
});

test("the rate limiter delays the request that exceeds the limit", async () => {
  let now = 0;
  const waits: number[] = [];
  const acquire = createRateLimiter({
    limit: 2,
    intervalMs: 1000,
    now: () => now,
    sleep: async (ms) => {
      waits.push(ms);
      now += ms;
    },
  });
  await Promise.all([acquire(), acquire(), acquire()]);
  assert.deepEqual(waits, [1000]);
});

test("okStructured returns the text and the structured content", () => {
  assert.deepEqual(okStructured("hi", { total: 1 }), {
    content: [{ type: "text", text: "hi" }],
    structuredContent: { total: 1 },
  });
});
