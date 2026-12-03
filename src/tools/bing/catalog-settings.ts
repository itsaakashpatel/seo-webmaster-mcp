import { SITE, SITE_AND_URL } from "./inputs.js";
import type { BingReadTool } from "./read-tool.js";

export const SETTINGS_READ_TOOLS: readonly BingReadTool[] = [
  {
    name: "bing_get_blocked_urls",
    area: "blocking",
    title: "Bing Blocked URLs",
    description: "URLs that are blocked from Bing results.",
    method: "GetBlockedUrls",
    inputs: SITE,
    output: "list",
  },
  {
    name: "bing_get_page_preview_blocks",
    area: "blocking",
    title: "Bing Page Preview Blocks",
    description: "Active page preview blocks.",
    method: "GetActivePagePreviewBlocks",
    inputs: SITE,
    output: "list",
  },
  {
    name: "bing_get_country_region_settings",
    area: "regional",
    title: "Bing Country Region Settings",
    description: "Country and region targeting settings.",
    method: "GetCountryRegionSettings",
    inputs: SITE,
    output: "list",
  },
  {
    name: "bing_get_query_parameters",
    area: "parameters",
    title: "Bing Query Parameters",
    description: "URL query parameters that Bing handles for the site.",
    method: "GetQueryParameters",
    inputs: SITE,
    output: "list",
  },
  {
    name: "bing_get_deep_link",
    area: "deprecated",
    title: "Bing Deep Link",
    description:
      "Deprecated: deep links for one URL. Bing returned HTTP 404 for this method in December 2026.",
    method: "GetDeepLink",
    inputs: SITE_AND_URL,
    output: "list",
  },
  {
    name: "bing_get_deep_link_algo_urls",
    area: "deprecated",
    title: "Bing Deep Link Algorithm URLs",
    description:
      "Deprecated: URLs with deep links. Bing returned HTTP 404 for this method in December 2026.",
    method: "GetDeepLinkAlgoUrls",
    inputs: SITE,
    output: "list",
  },
];
