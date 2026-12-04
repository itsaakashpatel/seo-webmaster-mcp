import { z } from "zod";
import { wireNames, wireNumber, wireObject, type WireField } from "../../providers/bing/wire.js";
import { RESULT_PAGE, SITE, SITE_AND_URL } from "./inputs.js";
import type { BingReadTool, ToolArgs } from "./read-tool.js";

/** An omitted filter means `any`. */
function filterInput(field: WireField) {
  return z
    .enum(wireNames(field))
    .optional()
    .transform((name) => wireNumber(field, name ?? "any"));
}

/** The zod transform already turned each filter name into its Bing number. */
function toChildrenBody({
  siteUrl,
  url,
  resultPage,
  ...filters
}: ToolArgs): Record<string, unknown> {
  return {
    siteUrl,
    url,
    page: resultPage,
    filterProperties: wireObject("FilterProperties", {
      CrawlDateFilter: filters.crawlDate,
      DiscoveredDateFilter: filters.discoveredDate,
      DocFlagsFilters: filters.docFlags,
      HttpCodeFilters: filters.httpCode,
    }),
  };
}

export const CRAWL_AND_URL_READ_TOOLS: readonly BingReadTool[] = [
  {
    name: "bing_get_crawl_stats",
    title: "Bing Crawl Stats",
    description: "Daily crawl counts, pages in the index and inbound links.",
    method: "GetCrawlStats",
    inputs: SITE,
    output: "list",
  },
  {
    name: "bing_get_crawl_issues",
    title: "Bing Crawl Issues",
    description: "URLs that have crawl issues.",
    method: "GetCrawlIssues",
    inputs: SITE,
    output: "list",
  },
  {
    name: "bing_get_crawl_settings",
    title: "Bing Crawl Settings",
    description: "The crawl rate for each hour and the crawl boost state.",
    method: "GetCrawlSettings",
    inputs: SITE,
    output: "record",
  },
  {
    name: "bing_get_link_counts",
    title: "Bing Link Counts",
    description: "Pages of the site with their inbound link counts. Bing makes the result pages.",
    method: "GetLinkCounts",
    inputs: { ...SITE, resultPage: RESULT_PAGE },
    output: "record",
    rename: { resultPage: "page" },
  },
  {
    name: "bing_get_url_links",
    title: "Bing URL Links",
    description: "Inbound links and anchor texts for one URL. Bing makes the result pages.",
    method: "GetUrlLinks",
    inputs: { ...SITE_AND_URL, resultPage: RESULT_PAGE },
    output: "record",
    rename: { url: "link", resultPage: "page" },
  },
  {
    name: "bing_get_connected_pages",
    title: "Bing Connected Pages",
    description: "Pages connected to the site.",
    method: "GetConnectedPages",
    inputs: SITE,
    output: "list",
  },
  {
    name: "bing_get_deep_link_blocks",
    title: "Bing Deep Link Blocks",
    description: "Blocked deep links.",
    method: "GetDeepLinkBlocks",
    inputs: SITE,
    output: "list",
  },
  {
    name: "bing_get_url_info",
    title: "Bing URL Info",
    description: "Index data for one URL: discovery date, last crawl and size.",
    method: "GetUrlInfo",
    inputs: SITE_AND_URL,
    output: "record",
  },
  {
    name: "bing_get_url_traffic_info",
    title: "Bing URL Traffic Info",
    description: "Clicks and impressions for one URL.",
    method: "GetUrlTrafficInfo",
    inputs: SITE_AND_URL,
    output: "record",
  },
  {
    name: "bing_get_children_url_info",
    title: "Bing Children URL Info",
    description: "Index data for the URLs below one URL, with filters.",
    method: "GetChildrenUrlInfo",
    inputs: {
      ...SITE_AND_URL,
      resultPage: RESULT_PAGE,
      crawlDate: filterInput("crawlDate"),
      discoveredDate: filterInput("discoveredDate"),
      docFlags: filterInput("docFlags"),
      httpCode: filterInput("httpCode"),
    },
    output: "resultPage",
    toBody: toChildrenBody,
  },
  {
    name: "bing_get_children_url_traffic_info",
    title: "Bing Children URL Traffic",
    description: "Clicks and impressions for the URLs below one URL.",
    method: "GetChildrenUrlTrafficInfo",
    inputs: { ...SITE_AND_URL, resultPage: RESULT_PAGE },
    output: "resultPage",
    rename: { resultPage: "page" },
  },
];
