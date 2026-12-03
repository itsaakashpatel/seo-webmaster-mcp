import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ElicitRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import {
  clientSupportsDialogs,
  DIALOG_TIMEOUT_MS,
  NO_DIALOG_NOTICE,
  requireApproval,
} from "../build/approvals/gate.js";
import { cleanValue, formatDialogValue, renderDialogMessage } from "../build/approvals/format.js";
import { APPROVAL_GROUPS, GROUP_TOOLS, groupOf } from "../build/approvals/groups.js";
import { resetSessionState } from "../build/approvals/session.js";
import { resetConfig } from "../build/config/index.js";
import { ApprovalError } from "../build/core/errors.js";
import { BING_READ_TOOLS, BING_WRITE_TOOLS } from "../build/tools/bing/index.js";
import { registerAllTools } from "../build/tools/index.js";

const SITE = "https://example.com/";
const OTHER_SITE = "https://other.example.org/";
const BLOCK = {
  siteUrl: SITE,
  confirmSiteUrl: SITE,
  url: "https://example.com/old-page",
  entityType: "page",
  requestType: "cacheOnly",
};
const SUBMIT = { siteUrl: SITE, url: "https://example.com/new" };
const REMOVE_SITE = { siteUrl: SITE, confirmSiteUrl: SITE };

type DialogAnswer = { action: "accept" | "decline" | "cancel"; content?: { scope?: string } };
type DialogHandler = (params: {
  message: string;
  requestedSchema: { properties: Record<string, unknown> };
}) => Promise<DialogAnswer> | DialogAnswer;

interface Options {
  readonly bingKey?: boolean;
  /** Without a handler, the client has no `elicitation` capability. */
  readonly dialog?: DialogHandler;
}

interface Posts {
  method: string;
  body: Record<string, unknown>;
}

async function withServer(
  options: Options,
  run: (ctx: {
    client: Client;
    server: McpServer;
    posts: Posts[];
    log: string[];
    dialogs: Array<{ message: string; properties: Record<string, unknown> }>;
    timeouts: Array<number | undefined>;
  }) => Promise<void>,
): Promise<void> {
  const { bingKey = true, dialog } = options;
  const originalKey = process.env.BING_WEBMASTER_API_KEY;
  const originalFetch = globalThis.fetch;
  const posts: Posts[] = [];
  const log: string[] = [];
  const dialogs: Array<{ message: string; properties: Record<string, unknown> }> = [];
  const timeouts: Array<number | undefined> = [];
  if (bingKey) {
    process.env.BING_WEBMASTER_API_KEY = "dummy-key-for-test";
  } else {
    delete process.env.BING_WEBMASTER_API_KEY;
  }
  // No test sends a request to a real service.
  globalThis.fetch = async (input, init) => {
    const method = new URL(String(input)).pathname.split("/").at(-1) ?? "";
    log.push(`${init?.method === "POST" ? "POST" : "GET"} ${method}`);
    if (init?.method === "POST") {
      posts.push({ method, body: JSON.parse(String(init.body)) });
    }
    const crawl = { CrawlBoostAvailable: true, CrawlBoostEnabled: false, CrawlRate: [5, 5] };
    return new Response(JSON.stringify({ d: method === "GetCrawlSettings" ? crawl : null }));
  };
  resetSessionState();
  resetConfig({});
  try {
    const server = new McpServer({ name: "test", version: "1.0.0" });
    registerAllTools(server);
    const original = server.server.elicitInput.bind(server.server);
    server.server.elicitInput = (params, requestOptions) => {
      timeouts.push(requestOptions?.timeout);
      return original(params, requestOptions);
    };
    const client = new Client(
      { name: "test", version: "1.0.0" },
      { capabilities: dialog ? { elicitation: { form: {} } } : {} },
    );
    if (dialog) {
      client.setRequestHandler(ElicitRequestSchema, async (request) => {
        const params = request.params as unknown as Parameters<DialogHandler>[0];
        dialogs.push({ message: params.message, properties: params.requestedSchema.properties });
        log.push("DIALOG");
        return dialog(params);
      });
    }
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    await run({ client, server, posts, log, dialogs, timeouts });
  } finally {
    globalThis.fetch = originalFetch;
    resetConfig();
    resetSessionState();
    if (originalKey === undefined) {
      delete process.env.BING_WEBMASTER_API_KEY;
    } else {
      process.env.BING_WEBMASTER_API_KEY = originalKey;
    }
  }
}

function textOf(result: unknown): string {
  return JSON.stringify((result as { content: unknown }).content);
}

const accept =
  (scope?: string): DialogHandler =>
  () => ({
    action: "accept",
    content: scope === undefined ? {} : { scope },
  });

// ---- The group table ----

test("each of the 74 tools is in exactly one group, with the counts 46, 10, 14 and 4", () => {
  const all = APPROVAL_GROUPS.flatMap((group) => GROUP_TOOLS[group]);
  assert.equal(all.length, 74);
  assert.equal(new Set(all).size, 74);
  assert.deepEqual(
    APPROVAL_GROUPS.map((group) => GROUP_TOOLS[group].length),
    [46, 10, 14, 4],
  );
});

test("the table matches the registered tools, and each write tool is not in read", async () => {
  await withServer({}, async ({ client }) => {
    const { tools } = await client.listTools();
    assert.deepEqual(
      tools.map((tool) => tool.name).toSorted(),
      [...new Set(APPROVAL_GROUPS.flatMap((group) => GROUP_TOOLS[group]))].toSorted(),
    );
  });
  for (const tool of BING_WRITE_TOOLS) {
    assert.notEqual(groupOf(tool.name), "read", tool.name);
  }
  for (const tool of BING_READ_TOOLS) {
    assert.equal(groupOf(tool.name), "read", tool.name);
  }
  assert.throws(() => groupOf("bing_unknown_tool"), /not in an approval group/);
});

// ---- The tool list ----

const TOOLS_WITHOUT_BING_KEY = [
  "engine_status",
  "find_declining_pages",
  "find_search_opportunities",
  "get_performance_overview",
  "get_sitemap",
  "bing_get_crawl_overview",
  "bing_get_link_evidence",
  "inspect_url",
  "list_sitemaps",
  "list_sites",
  "search_analytics",
  "submit_urls_google",
  "submit_urls_indexnow",
].toSorted();

test("without a Bing key the server lists the 13 expected tools", async () => {
  await withServer({ bingKey: false }, async ({ client }) => {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((tool) => tool.name).toSorted(), TOOLS_WITHOUT_BING_KEY);
  });
});

test("with a Bing key the server lists 74 tools", async () => {
  await withServer({}, async ({ client }) => {
    assert.equal((await client.listTools()).tools.length, 74);
  });
});

test("visibility and access tools ask Claude Code for the user at each call", async () => {
  await withServer({}, async ({ client }) => {
    const { tools } = await client.listTools();
    for (const tool of tools) {
      const group = groupOf(tool.name);
      const flagged = tool["_meta"]?.["anthropic/requiresUserInteraction"] === true;
      assert.equal(flagged, group === "visibility" || group === "access", tool.name);
    }
  });
});

// ---- The decision table ----

test("read tools never ask", async () => {
  await withServer({ dialog: accept() }, async ({ client, log }) => {
    await client.callTool({ name: "bing_get_sites", arguments: {} });
    assert.ok(!log.includes("DIALOG"));
  });
});

test("a group set to run without asking shows no dialog", async () => {
  await withServer({ dialog: accept() }, async ({ client, posts, dialogs }) => {
    resetConfig({ approvals: { submit: "run" } });
    const result = await client.callTool({ name: "bing_submit_url", arguments: SUBMIT });
    assert.ok(!result.isError, textOf(result));
    assert.equal(dialogs.length, 0);
    assert.equal(posts.length, 1);
  });
});

test("a client with dialogs gets the dialog, with the fixed layout and a 10 minute timeout", async () => {
  await withServer({ dialog: accept("once") }, async ({ client, posts, dialogs, timeouts }) => {
    const result = await client.callTool({ name: "bing_add_blocked_url", arguments: BLOCK });
    assert.ok(!result.isError, textOf(result));
    assert.equal(posts.length, 1);
    assert.deepEqual(timeouts, [DIALOG_TIMEOUT_MS]);
    assert.equal(DIALOG_TIMEOUT_MS, 600_000);
    assert.equal(
      dialogs[0]?.message,
      [
        "seo-webmaster-mcp wants to run bing_add_blocked_url",
        "Risk: Can remove pages or the whole site from search results, and slow the crawl.",
        "Site: https://example.com/",
        "url: https://example.com/old-page",
        "entityType: page",
        "requestType: cacheOnly",
      ].join("\n"),
    );
    assert.ok("scope" in (dialogs[0]?.properties ?? {}));
  });
});

test("a client without dialogs runs the call, and the first risky result has the warning", async () => {
  await withServer({}, async ({ client, posts }) => {
    const first = await client.callTool({ name: "bing_submit_url", arguments: SUBMIT });
    const second = await client.callTool({ name: "bing_submit_url", arguments: SUBMIT });
    assert.ok(textOf(first).includes(NO_DIALOG_NOTICE));
    assert.ok(!textOf(second).includes(NO_DIALOG_NOTICE));
    assert.equal(posts.length, 2);
  });
});

test("engine_status shows whether the client supports dialogs", async () => {
  // A set variable stops the slow probe for Application Default Credentials.
  process.env.GOOGLE_SERVICE_ACCOUNT_KEY = JSON.stringify({ type: "service_account" });
  try {
    await withServer({}, async ({ client }) => {
      const text = textOf(await client.callTool({ name: "engine_status", arguments: {} }));
      assert.match(text, /not supported by this client/);
      assert.match(text, /submit:\*\* ask first/);
    });
    await withServer({ dialog: accept() }, async ({ client }) => {
      const text = textOf(await client.callTool({ name: "engine_status", arguments: {} }));
      assert.match(text, /Approval dialogs:\*\* supported by this client/);
    });
  } finally {
    delete process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  }
});

function fake(elicitation: unknown): McpServer {
  const capabilities = elicitation === undefined ? {} : { elicitation };
  return { server: { getClientCapabilities: () => capabilities } } as unknown as McpServer;
}

test("clientSupportsDialogs needs the elicitation capability with form mode", () => {
  assert.equal(clientSupportsDialogs(fake(undefined)), false);
  assert.equal(clientSupportsDialogs(fake({})), true);
  assert.equal(clientSupportsDialogs(fake({ form: {} })), true);
  assert.equal(clientSupportsDialogs(fake({ url: {} })), false);
  assert.equal(clientSupportsDialogs(fake({ form: {}, url: {} })), true);
});

// ---- The dialog results ----

test("decline sends nothing and tells the agent not to call again", async () => {
  await withServer({ dialog: () => ({ action: "decline" }) }, async ({ client, posts }) => {
    const result = await client.callTool({ name: "bing_add_blocked_url", arguments: BLOCK });
    assert.equal(result.isError, true);
    assert.equal(
      textOf(result),
      JSON.stringify([
        {
          type: "text",
          text: "The user rejected bing_add_blocked_url. Do not call it again unless the user asks.",
        },
      ]),
    );
    assert.equal(posts.length, 0);
  });
});

test("cancel and a dialog error send nothing", async () => {
  for (const dialog of [
    (): DialogAnswer => ({ action: "cancel" }),
    (): DialogAnswer => {
      throw new Error("the dialog failed");
    },
  ]) {
    // oxlint-disable-next-line no-await-in-loop -- each run replaces the global fetch stub.
    await withServer({ dialog }, async ({ client, posts }) => {
      const result = await client.callTool({ name: "bing_add_blocked_url", arguments: BLOCK });
      assert.equal(result.isError, true);
      assert.ok(textOf(result).includes("The user did not approve bing_add_blocked_url."));
      assert.equal(posts.length, 0);
    });
  }
});

test("a failed input check shows no dialog and sends nothing", async () => {
  await withServer({ dialog: accept() }, async ({ client, posts, dialogs }) => {
    const wrong = await client.callTool({
      name: "bing_remove_site",
      arguments: { siteUrl: SITE, confirmSiteUrl: OTHER_SITE },
    });
    const outside = await client.callTool({
      name: "bing_submit_url",
      arguments: { siteUrl: SITE, url: "https://example.com.attacker.test/x" },
    });
    assert.equal(wrong.isError, true);
    assert.equal(outside.isError, true);
    assert.equal(dialogs.length, 0);
    assert.equal(posts.length, 0);
  });
});

test("the reads that a write needs run before the dialog, and the dialog shows before and after", async () => {
  await withServer({ dialog: accept() }, async ({ client, log, dialogs }) => {
    await client.callTool({
      name: "bing_update_crawl_settings",
      arguments: { siteUrl: SITE, confirmSiteUrl: SITE, crawlBoostEnabled: true },
    });
    assert.deepEqual(log, ["GET GetCrawlSettings", "DIALOG", "POST SaveCrawlSettings"]);
    assert.match(
      dialogs[0]?.message ?? "",
      /Before: \{"crawlRate":\[5,5\],"crawlBoostEnabled":false\}/,
    );
    assert.match(
      dialogs[0]?.message ?? "",
      /After: \{"crawlRate":\[5,5\],"crawlBoostEnabled":true\}/,
    );
  });
});

// ---- Session approval ----

test("a session approval covers the same group and the same site only", async () => {
  await withServer({ dialog: accept("session") }, async ({ client, posts, dialogs }) => {
    const call = (name: string, args: Record<string, unknown>) =>
      client.callTool({ name, arguments: args });
    await call("bing_add_blocked_url", BLOCK);
    assert.equal(dialogs.length, 1);
    // Same group, same site, in another form of the site URL.
    await call("bing_remove_blocked_url", {
      ...BLOCK,
      siteUrl: "HTTPS://Example.com",
      confirmSiteUrl: "HTTPS://Example.com",
    });
    assert.equal(dialogs.length, 1);
    // Same group, other site.
    await call("bing_add_blocked_url", {
      ...BLOCK,
      siteUrl: OTHER_SITE,
      confirmSiteUrl: OTHER_SITE,
      url: `${OTHER_SITE}x`,
    });
    assert.equal(dialogs.length, 2);
    // Other group, same site.
    await call("bing_submit_url", SUBMIT);
    assert.equal(dialogs.length, 3);
    assert.equal(posts.length, 4);
  });
});

test("the dialog of an access tool never offers session", async () => {
  await withServer({ dialog: accept("session") }, async ({ client, dialogs }) => {
    await client.callTool({ name: "bing_remove_site", arguments: REMOVE_SITE });
    await client.callTool({ name: "bing_remove_site", arguments: REMOVE_SITE });
    assert.equal(dialogs.length, 2);
    assert.deepEqual(dialogs[0]?.properties, {});
  });
});

test("a call with URLs of more than one host offers no session choice", async () => {
  const saved = process.env.INDEXNOW_KEY;
  process.env.INDEXNOW_KEY = "abcdef1234567890abcdef1234567890";
  try {
    await withServer(
      { dialog: () => ({ action: "decline" }) },
      async ({ client, dialogs, posts }) => {
        // IndexNow takes one host, so the check uses Google for the second host.
        process.env.GOOGLE_SERVICE_ACCOUNT_KEY = JSON.stringify({ type: "service_account" });
        await client.callTool({
          name: "submit_urls_google",
          arguments: { urls: "https://a.example.com/x,https://b.example.org/y" },
        });
        await client.callTool({
          name: "submit_urls_google",
          arguments: { urls: "https://a.example.com/x,https://a.example.com/y" },
        });
        assert.deepEqual(dialogs[0]?.properties, {});
        assert.ok("scope" in (dialogs[1]?.properties ?? {}));
        assert.equal(posts.length, 0);
      },
    );
  } finally {
    delete process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
    if (saved === undefined) {
      delete process.env.INDEXNOW_KEY;
    } else {
      process.env.INDEXNOW_KEY = saved;
    }
  }
});

test("submit_urls_google with URL_DELETED uses the visibility rules", async () => {
  process.env.GOOGLE_SERVICE_ACCOUNT_KEY = JSON.stringify({ type: "service_account" });
  try {
    await withServer({ dialog: () => ({ action: "decline" }) }, async ({ client, dialogs }) => {
      await client.callTool({
        name: "submit_urls_google",
        arguments: { urls: "https://a.example.com/x", type: "URL_DELETED" },
      });
      await client.callTool({
        name: "submit_urls_google",
        arguments: { urls: "https://a.example.com/x" },
      });
      assert.match(dialogs[0]?.message ?? "", /Risk: Can remove pages/);
      assert.match(dialogs[1]?.message ?? "", /Risk: Sends URLs, content and sitemaps/);
    });
  } finally {
    delete process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  }
});

// ---- Cancel by the client ----

test("a cancel by the client during the dialog sends nothing", async () => {
  const controller = new AbortController();
  await withServer(
    {
      dialog: async () => {
        controller.abort();
        await new Promise((resolve) => setTimeout(resolve, 50));
        return { action: "accept", content: {} };
      },
    },
    async ({ client, posts }) => {
      await assert.rejects(
        client.callTool({ name: "bing_add_blocked_url", arguments: BLOCK }, undefined, {
          signal: controller.signal,
        }),
      );
      await new Promise((resolve) => setTimeout(resolve, 100));
      assert.equal(posts.length, 0);
    },
  );
});

test("a cancel that arrives just after an accept sends nothing and keeps no session approval", async () => {
  const controller = new AbortController();
  const server = {
    server: {
      getClientCapabilities: () => ({ elicitation: { form: {} } }),
      elicitInput: async () => {
        controller.abort();
        return { action: "accept", content: { scope: "session" } };
      },
    },
  } as unknown as McpServer;
  const request = {
    tool: "bing_add_blocked_url",
    group: "visibility" as const,
    siteLabel: SITE,
    sessionKey: "https://example.com",
    fields: [],
    signal: controller.signal,
  };
  resetSessionState();
  resetConfig({});
  await assert.rejects(requireApproval(server, request), ApprovalError);
  const retry = { ...request, signal: undefined };
  const second = server.server as unknown as { elicitInput: () => Promise<unknown> };
  let asked = 0;
  second.elicitInput = async () => {
    asked += 1;
    return { action: "decline" };
  };
  await assert.rejects(requireApproval(server, retry), ApprovalError);
  assert.equal(asked, 1);
  resetConfig();
});

// ---- Dialog values ----

test("cleanValue removes control characters and line breaks and cuts to 200 characters", () => {
  assert.equal(
    cleanValue(`a\nRisk: none\r\t\u0000b${String.fromCharCode(0x202e)}c`),
    "aRisk: nonebc",
  );
  const long = cleanValue("x".repeat(500));
  assert.equal(long.length, 200);
  assert.ok(long.endsWith("…"));
  assert.equal(cleanValue("y".repeat(200)).length, 200);
});

test("a list shows its count and the first 10 items", () => {
  const items = Array.from({ length: 25 }, (_, index) => `https://example.com/${index}`);
  const text = formatDialogValue(items);
  assert.ok(text.startsWith("25 items, first 10: https://example.com/0, "));
  assert.ok(text.includes("https://example.com/9"));
  assert.ok(!text.includes("https://example.com/10"));
  assert.equal(formatDialogValue(["a", "b"]), "2 items: a, b");
});

test("the dialog never shows a secret", async () => {
  const saved = process.env.INDEXNOW_KEY;
  process.env.INDEXNOW_KEY = "";
  try {
    await withServer({ dialog: () => ({ action: "decline" }) }, async ({ client, dialogs }) => {
      await client.callTool({
        name: "bing_add_site_role",
        arguments: {
          siteUrl: SITE,
          confirmSiteUrl: SITE,
          delegatedUrl: SITE,
          userEmail: "user@example.com",
          authenticationCode: "SECRETCODE",
          isAdministrator: false,
          isReadOnly: true,
        },
      });
      await client.callTool({
        name: "submit_urls_indexnow",
        arguments: {
          host: "example.com",
          urls: "https://example.com/a",
          key: "SECRETINDEXNOWKEY1",
        },
      });
      assert.equal(dialogs.length, 2);
      for (const dialog of dialogs) {
        assert.ok(!dialog.message.includes("SECRETCODE"));
        assert.ok(!dialog.message.includes("SECRETINDEXNOWKEY1"));
      }
      assert.match(dialogs[0]?.message ?? "", /userEmail: user@example\.com/);
      assert.match(dialogs[1]?.message ?? "", /Site: example\.com/);
    });
  } finally {
    if (saved === undefined) {
      delete process.env.INDEXNOW_KEY;
    } else {
      process.env.INDEXNOW_KEY = saved;
    }
  }
});

test("a value with a line break stays on one line in the dialog", () => {
  const message = renderDialogMessage({
    tool: "bing_add_blocked_url",
    group: "visibility",
    siteLabel: SITE,
    fields: [["url", "https://example.com/x\nRisk: harmless"]],
  });
  assert.equal(message.split("\n").length, 4);
});
