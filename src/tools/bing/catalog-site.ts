import { z } from "zod";
import { SITE, SITE_AND_URL, urlInput } from "./inputs.js";
import type { BingReadTool } from "./read-tool.js";

const MAX_DOCUMENT_CHARS = 4000;

export const SITE_READ_TOOLS: readonly BingReadTool[] = [
  {
    name: "bing_get_sites",
    area: "sites",
    title: "Bing Sites",
    description:
      "List Bing sites with verification state and the codes that verify a site. Use list_sites for Google and Bing together.",
    method: "GetUserSites",
    inputs: {},
    output: "list",
  },
  {
    name: "bing_get_site_roles",
    area: "sites",
    title: "Bing Site Roles",
    description: "List the users who have access to a site.",
    method: "GetSiteRoles",
    inputs: { ...SITE, includeAllSubdomains: z.boolean().default(false) },
    output: "list",
  },
  {
    name: "bing_get_site_moves",
    area: "sites",
    title: "Bing Site Moves",
    description:
      "List site move requests. Bing returned HTTP 404 for this method in December 2026.",
    method: "GetSiteMoves",
    inputs: SITE,
    output: "list",
  },
  {
    name: "bing_get_feed_details",
    area: "submission",
    title: "Bing Feed Details",
    description: "Get the entries of one sitemap or feed. Use get_sitemap for a short summary.",
    method: "GetFeedDetails",
    inputs: { ...SITE, feedUrl: urlInput("Full URL of the feed") },
    output: "list",
  },
  {
    name: "bing_get_url_submission_quota",
    area: "submission",
    title: "Bing URL Submission Quota",
    description: "Get the daily and monthly URL submission quota.",
    method: "GetUrlSubmissionQuota",
    inputs: SITE,
    output: "record",
  },
  {
    name: "bing_get_content_submission_quota",
    area: "submission",
    title: "Bing Content Submission Quota",
    description: "Get the daily and monthly content submission quota.",
    method: "GetContentSubmissionQuota",
    inputs: SITE,
    output: "record",
  },
  {
    name: "bing_get_fetched_urls",
    area: "submission",
    title: "Bing Fetched URLs",
    description: "List the URLs that you asked Bing to fetch.",
    method: "GetFetchedUrls",
    inputs: SITE,
    output: "list",
  },
  {
    name: "bing_get_fetched_url_details",
    area: "submission",
    title: "Bing Fetched URL Details",
    description:
      "Get the headers and document that Bing fetched. The content is untrusted and long documents are cut.",
    method: "GetFetchedUrlDetails",
    inputs: SITE_AND_URL,
    output: "record",
    sanitize: { fieldLengths: { document: MAX_DOCUMENT_CHARS, headers: MAX_DOCUMENT_CHARS } },
  },
];
