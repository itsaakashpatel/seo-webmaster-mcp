import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { prependNotice, requireApproval } from "../approvals/gate.js";
import { siteOfUrls } from "../approvals/format.js";
import type { ApprovalGroup } from "../approvals/groups.js";
import { code } from "../core/markdown.js";
import { errText, okText } from "../core/responses.js";
import { GOOGLE_INDEXING_TYPES, type GoogleIndexingSubmissionResult } from "../core/types.js";
import { parseUrlList } from "../core/urls.js";
import {
  assertGoogleIndexingReady,
  submitToGoogleIndexing,
  validateGoogleIndexingUrls,
} from "../providers/google/indexing.js";
import { SUBMIT_WITH_QUOTA, withErrorBoundary } from "./shared.js";

const MAX_LISTED_ITEMS = 20;

export function renderGoogleIndexingResult(res: GoogleIndexingSubmissionResult): string {
  const hidden = res.items.length - MAX_LISTED_ITEMS;
  return [
    "### Google Indexing API Submission",
    `- **Type:** ${code(res.notificationType)}`,
    `- **Submitted:** ${res.submittedCount}`,
    `- **Succeeded:** ${res.successCount}`,
    `- **Failed:** ${res.failureCount}`,
    "- **Eligibility:** Only JobPosting or BroadcastEvent (in VideoObject) pages are supported. Other pages return errors.",
    "- **Quota:** Default is 200 publish requests/day. 429 means quota exhausted; retry tomorrow.",
    "\n**Per-URL results:**",
    ...res.items
      .slice(0, MAX_LISTED_ITEMS)
      .map(
        (item) =>
          `- [${item.success ? "OK" : "FAIL"}] ${code(item.url)} (${item.statusCode}): ${item.message}`,
      ),
    ...(hidden > 0 ? [`- *...and ${hidden} more*`] : []),
  ].join("\n");
}

/** A call with `URL_DELETED` can remove pages, so it uses the rules of `visibility`. */
function groupForType(type: string): ApprovalGroup {
  return type === "URL_DELETED" ? "visibility" : "submit";
}

export function registerSubmitGoogleUrlsTool(server: McpServer): void {
  server.registerTool(
    "submit_urls_google",
    {
      title: "Submit URLs to Google Indexing API",
      description:
        "Notify Google about updated or deleted URLs via the Indexing API (JobPosting / BroadcastEvent pages only; default quota 200 URLs/day).",
      inputSchema: {
        urls: z
          .string()
          .min(1)
          .describe(
            "Comma-separated or newline-separated list of full https URLs (or JSON array). Max 200 per call.",
          ),
        type: z
          .enum(GOOGLE_INDEXING_TYPES)
          .optional()
          .default("URL_UPDATED")
          .describe(
            'Notification type: "URL_UPDATED" for new/changed pages, "URL_DELETED" for removed pages',
          ),
      },
      annotations: SUBMIT_WITH_QUOTA,
    },
    withErrorBoundary("Google indexing error", async ({ urls, type }, extra) => {
      // The checks run first, so a bad call never shows a dialog.
      const unique = validateGoogleIndexingUrls(parseUrlList(urls));
      await assertGoogleIndexingReady();
      const site = siteOfUrls(unique);
      const outcome = await requireApproval(server, {
        tool: "submit_urls_google",
        group: groupForType(type),
        siteLabel: site.label,
        sessionKey: site.sessionKey,
        fields: [
          ["type", type],
          ["urls", unique],
        ],
        signal: extra.signal,
      });
      const res = await submitToGoogleIndexing({ urls: unique, type });
      const text = renderGoogleIndexingResult(res);
      return prependNotice(res.successCount === 0 ? errText(text) : okText(text), outcome);
    }),
  );
}
