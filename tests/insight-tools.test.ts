import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getSearchConsoleClient } from "../build/providers/google/auth.js";
import { registerAllTools } from "../build/tools/index.js";

const SITE = "https://example.com/";
const PAGE = "https://example.com/a";

interface Report {
  dataStatus: string;
  periods: { name: string; startDate: string; endDate: string }[];
  summary: Record<string, Record<string, number>> | null;
  lists: Record<string, { items: Record<string, unknown>[]; total: number }>;
}

function bingDate(date: string): string {
  return `/Date(${Date.parse(`${date}T00:00:00Z`)})/`;
}

function weekly(date: string, query: string, clicks: number) {
  return {
    Date: bingDate(date),
    Query: query,
    Clicks: clicks,
    Impressions: 500,
    AvgImpressionPosition: 3,
  };
}

// Two weeks for each period. The newest bucket is 2026-11-27.
const WEEKS = ["2026-11-06", "2026-11-13", "2026-11-20", "2026-11-27"];
const PAGES = WEEKS.flatMap((date, index) => [weekly(date, PAGE, index < 2 ? 20 : 5)]);
const RESPONSES: Record<string, unknown> = {
  GetQueryStats: WEEKS.map((date) => weekly(date, "alpha", 4)),
  GetPageStats: PAGES,
  GetPageQueryStats: WEEKS.map((date, index) => weekly(date, "alpha", index < 2 ? 9 : 1)),
  GetRankAndTrafficStats: [
    { Date: bingDate("2026-11-26"), Clicks: 7, Impressions: 70 },
    { Date: bingDate("2026-11-01"), Clicks: 3, Impressions: 30 },
  ],
  GetCrawlStats: Array.from({ length: 14 }, (_, day) => ({
    Date: bingDate(`2026-11-${String(day + 10).padStart(2, "0")}`),
    CrawledPages: day < 7 ? 10 : 20,
    InIndex: day,
  })),
  GetCrawlIssues: [{ Url: PAGE, InLinks: 2, Issues: 4 }],
  GetUrlLinks: { Details: [{ Url: "https://www.other.com/x", AnchorText: "hi" }], TotalPages: 9 },
  GetLinkCounts: { Links: [{ Url: PAGE, Count: 4 }], TotalPages: 1 },
};

async function callBing(
  name: string,
  args: Record<string, unknown>,
  failing = "",
): Promise<Report> {
  const originalKey = process.env.BING_WEBMASTER_API_KEY;
  const originalFetch = globalThis.fetch;
  process.env.BING_WEBMASTER_API_KEY = "dummy-key-for-test";
  globalThis.fetch = async (input) => {
    const method = new URL(String(input)).pathname.split("/").at(-1) ?? "";
    return method === failing
      ? new Response("down", { status: 500 })
      : new Response(JSON.stringify({ d: RESPONSES[method] }));
  };
  try {
    return await call(name, { siteUrl: SITE, ...args });
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) {
      delete process.env.BING_WEBMASTER_API_KEY;
    } else {
      process.env.BING_WEBMASTER_API_KEY = originalKey;
    }
  }
}

async function call(name: string, args: Record<string, unknown>): Promise<Report> {
  const server = new McpServer({ name: "test", version: "1.0.0" });
  registerAllTools(server);
  const client = new Client({ name: "test", version: "1.0.0" });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  const result = await client.callTool({ name, arguments: args });
  assert.ok(!result.isError, JSON.stringify(result.content));
  return result.structuredContent as unknown as Report;
}

test("performance overview compares Bing weeks and has no total position", async () => {
  const report = await callBing("get_performance_overview", { engine: "bing", days: 14 });
  assert.equal(report.dataStatus, "complete");
  assert.deepEqual(report.periods[0], {
    name: "current",
    startDate: "2026-11-20",
    endDate: "2026-11-27",
  });
  assert.equal(report.summary?.current?.clicks, 7);
  assert.equal(report.summary?.previous?.clicks, 3);
  assert.equal(report.summary?.current?.position, null);
  assert.equal(report.lists["page.changed"]?.total, 1);
});

test("a period that the data does not cover is insufficient and has no findings", async () => {
  const report = await callBing("get_performance_overview", { engine: "bing", days: 28 });
  assert.equal(report.dataStatus, "insufficient");
  assert.deepEqual(report.lists, {});
});

test("declining pages show the queries that lost clicks", async () => {
  const report = await callBing("find_declining_pages", { engine: "bing", days: 14 });
  const [page] = report.lists.declined?.items ?? [];
  assert.equal(page?.key, PAGE);
  assert.deepEqual(page?.queries, [{ query: "alpha", lostClicks: 16 }]);
});

test("a failed page query request makes the report partial", async () => {
  const report = await callBing(
    "find_declining_pages",
    { engine: "bing", days: 14 },
    "GetPageQueryStats",
  );
  assert.equal(report.dataStatus, "partial");
  assert.equal(report.lists.declined?.items[0]?.queries, null);
});

test("search opportunities run on the current period", async () => {
  const report = await callBing("find_search_opportunities", { engine: "bing", days: 14 });
  assert.equal(report.dataStatus, "complete");
  assert.equal(report.lists.opportunities?.total, 0);
});

test("crawl overview adds daily counts but not the index size", async () => {
  const report = await callBing("bing_get_crawl_overview", { days: 7 });
  assert.equal(report.summary?.current?.crawledPages, 140);
  assert.equal(report.summary?.previous?.crawledPages, 70);
  assert.equal(report.summary?.inIndex, 13);
  assert.equal(report.lists.currentIssues?.items[0]?.issue, "code4xx");
});

test("link evidence stops at the page budget and reports capped", async () => {
  const report = await callBing("bing_get_link_evidence", { url: PAGE, maxResultPages: 2 });
  assert.equal(report.dataStatus, "capped");
  assert.deepEqual(report.lists.linkingDomains?.items, [{ domain: "other.com", links: 2 }]);
});

test("link evidence without a URL ranks the pages of the site", async () => {
  const report = await callBing("bing_get_link_evidence", {});
  assert.equal(report.dataStatus, "complete");
  assert.equal(report.lists.pages?.total, 1);
});

test("the Google source takes the newest final date and totals without dimensions", async () => {
  const originalKey = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  process.env.GOOGLE_SERVICE_ACCOUNT_KEY = JSON.stringify({
    client_email: "a@b.c",
    private_key: "x",
  });
  const api = getSearchConsoleClient().searchanalytics;
  const originalQuery = api.query;
  const bodies: Record<string, unknown>[] = [];
  Object.assign(api, {
    query: async ({ requestBody }: { requestBody: Record<string, unknown> }) => {
      bodies.push(requestBody);
      const dimensions = requestBody.dimensions as string[] | undefined;
      const key = dimensions?.[0] === "date" ? "2026-11-30" : PAGE;
      return {
        data: { rows: [{ keys: [key], clicks: 1, impressions: 2, ctr: 0.5, position: 1 }] },
      };
    },
  });
  try {
    const report = await call("get_performance_overview", {
      siteUrl: SITE,
      engine: "google",
      days: 7,
    });
    assert.deepEqual(report.periods[0], {
      name: "current",
      startDate: "2026-11-24",
      endDate: "2026-11-30",
    });
    assert.ok(bodies.some((body) => body.dimensions === undefined));
    assert.ok(bodies.every((body) => body.dataState === "final"));
  } finally {
    Object.assign(api, { query: originalQuery });
    if (originalKey === undefined) {
      delete process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
    } else {
      process.env.GOOGLE_SERVICE_ACCOUNT_KEY = originalKey;
    }
  }
});
