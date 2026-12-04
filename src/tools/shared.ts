import type { RequestHandlerExtra } from "@modelcontextprotocol/sdk/shared/protocol.js";
import type {
  ServerNotification,
  ServerRequest,
  ToolAnnotations,
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { ApprovalError, getErrorMessage } from "../core/errors.js";
import { formatCount } from "../core/markdown.js";
import { errText, type ToolResult } from "../core/responses.js";
import { QUERY_ENGINES, type SitemapInfo } from "../core/types.js";

export const engineSchema = z
  .enum(QUERY_ENGINES)
  .optional()
  .default("google")
  .describe("Search engine provider: 'google' or 'bing' (default: 'google')");

export const siteUrlSchema = z
  .string()
  .trim()
  .min(1)
  .describe(
    "Site URL exactly as verified (e.g. https://example.com/ or sc-domain:example.com for Google)",
  );

/** A tool that only reads data from the search engine. */
export const READ_ONLY: ToolAnnotations = {
  readOnlyHint: true,
  openWorldHint: true,
};

/** A tool that sends a notification. Repeating the call has no extra effect. */
export const SUBMIT: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
};

/**
 * Like `SUBMIT`, but each call uses daily quota, so clients must not retry it freely.
 * It is destructive because `URL_DELETED` asks the engine to remove a page.
 */
export const SUBMIT_WITH_QUOTA: ToolAnnotations = {
  ...SUBMIT,
  destructiveHint: true,
  idempotentHint: false,
};

/** The second argument of a tool handler. `signal` shows that the client cancelled the call. */
export type ToolExtra = RequestHandlerExtra<ServerRequest, ServerNotification>;

/**
 * Wraps a tool handler so that any thrown error becomes an MCP `isError` result that starts with
 * `errorPrefix`. Handlers can then throw freely and never need their own `try`/`catch`.
 * An `ApprovalError` is already a full message, so it gets no prefix.
 */
export function withErrorBoundary<Args>(
  errorPrefix: string,
  handler: (args: Args, extra: ToolExtra) => Promise<ToolResult>,
): (args: Args, extra: ToolExtra) => Promise<ToolResult> {
  return async (args, extra) => {
    try {
      return await handler(args, extra);
    } catch (err: unknown) {
      if (err instanceof ApprovalError) {
        return errText(err.message);
      }
      return errText(`${errorPrefix}: ${getErrorMessage(err)}`);
    }
  };
}

/** Renders the indexed / submitted breakdown. Bing has only a submitted count. */
export function renderSitemapCounts(sitemap: SitemapInfo): string[] {
  if (sitemap.contents?.length) {
    return sitemap.contents.map(
      (content) =>
        `- **${content.type}**: ${formatCount(content.indexed)} indexed / ${formatCount(content.submitted)} submitted`,
    );
  }
  return sitemap.submittedUrls === undefined
    ? []
    : [`- **Submitted URLs**: ${formatCount(sitemap.submittedUrls)}`];
}
