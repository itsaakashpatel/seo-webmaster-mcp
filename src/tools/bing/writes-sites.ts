import { z } from "zod";
import { asOptionalString } from "../../core/guards.js";
import { findSiteRole } from "../../providers/bing/writes.js";
import { toWireDate, wireNames, wireNumber, wireObject } from "../../providers/bing/wire.js";
import { SITE, SITE_AND_URL, urlInput } from "./inputs.js";
import type { ToolArgs } from "./read-tool.js";
import type { BingWriteTool, WriteRequest } from "./write-tool.js";

const MAX_BATCH_URLS = 500;
const MAX_CONTENT_BYTES = 1_048_576;
const BASE64_RE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

const base64Input = z
  .string()
  .regex(BASE64_RE, "Use valid base64")
  .refine((value) => Buffer.byteLength(value, "base64") <= MAX_CONTENT_BYTES, "1 MB at most");

const FEED = { ...SITE, feedUrl: urlInput("Full URL of the sitemap or feed") };

function checkRoleFlags({ isAdministrator, isReadOnly }: ToolArgs): void {
  if (isAdministrator && isReadOnly) {
    throw new Error("isAdministrator and isReadOnly cannot both be true.");
  }
}

async function prepareRoleRemoval(args: ToolArgs): Promise<WriteRequest> {
  const selector = {
    userEmail: String(args.userEmail),
    delegatedUrl: asOptionalString(args.delegatedUrl),
    role: asOptionalString(args.role),
  };
  const siteRole = await findSiteRole(String(args.siteUrl), selector);
  return { body: { siteUrl: args.siteUrl, siteRole } };
}

function prepareSiteMove(args: ToolArgs): WriteRequest {
  const settings = wireObject("SiteMoveSettings", {
    Date: toWireDate(Date.parse(`${String(args.date)}T00:00:00Z`)),
    MoveScope: wireNumber("moveScope", args.moveScope),
    MoveType: wireNumber("moveType", args.moveType),
    SourceUrl: args.sourceUrl,
    TargetUrl: args.targetUrl,
  });
  return { body: { siteUrl: args.siteUrl, settings } };
}

function prepareBatch({ siteUrl, urls }: ToolArgs): WriteRequest {
  return { body: { siteUrl, urlList: urls } };
}

function prepareContent(args: ToolArgs): WriteRequest {
  return { body: { ...args, dynamicServing: wireNumber("dynamicServing", args.dynamicServing) } };
}

export const SITE_WRITE_TOOLS: readonly BingWriteTool[] = [
  {
    name: "bing_add_site",
    title: "Bing Add Site",
    description: "Add a site to the Bing account. Verify it after with bing_verify_site.",
    kind: "add",
    method: "AddSite",
    inputs: SITE,
  },
  {
    name: "bing_verify_site",
    title: "Bing Verify Site",
    description: "Ask Bing to verify a site. First place the code that bing_get_sites returns.",
    kind: "add",
    method: "VerifySite",
    inputs: SITE,
    idempotent: true,
  },
  {
    name: "bing_add_site_role",
    title: "Bing Add Site Role",
    description: "Give a user access to a site. This changes who controls the site.",
    kind: "change",
    method: "AddSiteRoles",
    inputs: {
      ...SITE,
      delegatedUrl: urlInput("URL that the user gets access to"),
      userEmail: z.email(),
      authenticationCode: z.string().min(1).describe("Code from bing_get_sites"),
      isAdministrator: z.boolean(),
      isReadOnly: z.boolean(),
    },
    check: checkRoleFlags,
  },
  {
    name: "bing_remove_site",
    title: "Bing Remove Site",
    description: "Remove a site from the Bing account.",
    kind: "change",
    method: "RemoveSite",
    inputs: SITE,
  },
  {
    name: "bing_remove_site_role",
    title: "Bing Remove Site Role",
    description: "Remove the access of a user. See bing_get_site_roles first.",
    kind: "change",
    method: "RemoveSiteRole",
    inputs: {
      ...SITE,
      userEmail: z.email(),
      delegatedUrl: urlInput("Selects one role if more than one matches").optional(),
      role: z.enum(wireNames("role")).optional(),
    },
    prepare: prepareRoleRemoval,
  },
  {
    name: "bing_submit_site_move",
    title: "Bing Submit Site Move",
    description: "Tell Bing that a site or directory moved. This changes how Bing shows it.",
    kind: "change",
    method: "SubmitSiteMove",
    inputs: {
      ...SITE,
      sourceUrl: urlInput("Old URL, on the site"),
      targetUrl: urlInput("New URL"),
      moveScope: z.enum(wireNames("moveScope")),
      moveType: z.enum(wireNames("moveType")),
      date: z.iso.date("Use YYYY-MM-DD"),
    },
    prepare: prepareSiteMove,
  },
  {
    name: "bing_submit_url",
    title: "Bing Submit URL",
    description: "Submit one URL to Bing. Uses the daily quota.",
    kind: "add",
    method: "SubmitUrl",
    inputs: SITE_AND_URL,
  },
  {
    name: "bing_submit_url_batch",
    title: "Bing Submit URL Batch",
    description: "Submit up to 500 URLs to Bing. Uses the daily quota.",
    kind: "add",
    method: "SubmitUrlBatch",
    inputs: { ...SITE, urls: z.array(urlInput("URL on the site")).min(1).max(MAX_BATCH_URLS) },
    prepare: prepareBatch,
  },
  {
    name: "bing_submit_content",
    title: "Bing Submit Content",
    description: "Submit the content of a page to Bing. Uses the daily quota.",
    kind: "add",
    method: "SubmitContent",
    inputs: {
      ...SITE_AND_URL,
      httpMessage: base64Input.describe("Base64 of the HTTP response"),
      structuredData: base64Input.describe("Base64 of the structured data"),
      dynamicServing: z.enum(wireNames("dynamicServing")),
    },
    prepare: prepareContent,
  },
  {
    name: "bing_submit_feed",
    title: "Bing Submit Feed",
    description: "Submit a sitemap or feed to Bing.",
    kind: "add",
    method: "SubmitFeed",
    inputs: FEED,
    idempotent: true,
  },
  {
    name: "bing_fetch_url",
    title: "Bing Fetch URL",
    description: "Ask Bing to fetch a URL. Read the result with bing_get_fetched_url_details.",
    kind: "add",
    method: "FetchUrl",
    inputs: SITE_AND_URL,
  },
  {
    name: "bing_remove_feed",
    title: "Bing Remove Feed",
    description: "Remove a sitemap or feed from Bing.",
    kind: "change",
    method: "RemoveFeed",
    inputs: FEED,
  },
];
