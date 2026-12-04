import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { asFiniteNumber, asRecordArray, isRecord } from "../../core/guards.js";
import { groupByAnchor, groupByDomain, rankByLinkCount } from "../../core/insights/links.js";
import { toPage } from "../../core/paging.js";
import type { ToolResult } from "../../core/responses.js";
import { readBingOperation } from "../../providers/bing/operations.js";
import { urlInput } from "../bing/inputs.js";
import { READ_ONLY, withErrorBoundary } from "../shared.js";
import { INSIGHT_OUTPUT, toInsightResult, type InsightReport } from "./report.js";
import { LIMIT_INPUT, OFFSET_INPUT, SITE_INPUT } from "./shared.js";

interface Args {
  readonly siteUrl: string;
  readonly url?: string;
  readonly maxResultPages: number;
  readonly limit: number;
  readonly offset: number;
}

interface LinkPages {
  readonly rows: Record<string, unknown>[];
  readonly read: number;
  readonly total: number;
}

/** Reads Bing result pages one by one, up to the page budget. */
async function readLinkPages(
  { siteUrl, url, maxResultPages }: Args,
  previous: LinkPages = { rows: [], read: 0, total: 1 },
): Promise<LinkPages> {
  if (previous.read >= Math.min(previous.total, maxResultPages)) {
    return previous;
  }
  const page = String(previous.read);
  const data = await readBingOperation(
    url
      ? { method: "GetUrlLinks", params: { siteUrl, link: url, page } }
      : { method: "GetLinkCounts", params: { siteUrl, page } },
  );
  const record = isRecord(data) ? data : {};
  return readLinkPages(
    { siteUrl, url, maxResultPages, limit: 0, offset: 0 },
    {
      rows: [...previous.rows, ...asRecordArray(url ? record.details : record.links)],
      read: previous.read + 1,
      total: asFiniteNumber(record.totalPages, 0),
    },
  );
}

function toLists(rows: LinkPages["rows"], args: Args): InsightReport["lists"] {
  if (!args.url) {
    return { pages: toPage(rankByLinkCount(rows), args) };
  }
  return {
    linkingDomains: toPage(groupByDomain(rows), args),
    anchorTexts: toPage(groupByAnchor(rows), args),
  };
}

async function buildEvidence(args: Args): Promise<ToolResult> {
  const { rows, read, total } = await readLinkPages(args);
  return toInsightResult({
    title: "Bing Link Evidence",
    engine: "bing",
    siteUrl: args.siteUrl,
    status: read < total ? "capped" : "complete",
    periods: [],
    warnings: [
      `Read ${read} of ${total} Bing result pages.`,
      "This is not a complete backlink index. A missing link does not show that no link exists.",
    ],
    verify: [`Open Bing Webmaster Tools > Backlinks for ${args.siteUrl}.`],
    lists: toLists(rows, args),
  });
}

export function registerBingLinkEvidenceTool(server: McpServer): void {
  server.registerTool(
    "bing_get_link_evidence",
    {
      title: "Bing Link Evidence",
      description:
        "Without url: pages ranked by inbound links. With url: linking domains and anchor texts. Bing only. For raw rows use bing_get_link_counts or bing_get_url_links.",
      inputSchema: {
        ...SITE_INPUT,
        url: urlInput("Page to examine").optional(),
        maxResultPages: z.number().int().min(1).max(20).default(5),
        limit: LIMIT_INPUT,
        offset: OFFSET_INPUT,
      },
      outputSchema: INSIGHT_OUTPUT,
      annotations: READ_ONLY,
    },
    withErrorBoundary("Error getting link evidence", buildEvidence),
  );
}
