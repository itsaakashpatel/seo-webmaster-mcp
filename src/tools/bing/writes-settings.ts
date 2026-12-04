import { z } from "zod";
import { asRecord } from "../../core/guards.js";
import { readBingOperation } from "../../providers/bing/operations.js";
import { toWireDate, wireNames, wireNumber, wireObject } from "../../providers/bing/wire.js";
import { SITE, SITE_AND_URL, urlInput } from "./inputs.js";
import type { ToolArgs } from "./read-tool.js";
import type { BingWriteTool, WriteRequest } from "./write-tool.js";

const HOURS = 24;

const parameterInput = z
  .string()
  .regex(/^[A-Za-z0-9\-_.~:]+$/, "Use letters, digits and - _ . ~ :")
  .describe("URL query parameter name");
const DEEP_LINK_BLOCK = {
  ...SITE,
  market: z.string().min(1).describe("Market, e.g. en-US"),
  searchUrl: urlInput("Search result URL on the site"),
  deepLinkUrl: urlInput("Deep link URL on the site"),
};
const BLOCKED_URL = {
  ...SITE_AND_URL,
  entityType: z.enum(wireNames("entityType")),
  requestType: z.enum(wireNames("requestType")),
};
const REGION = {
  ...SITE_AND_URL,
  countryCode: z.string().regex(/^[a-z]{2}$/, "Use two lowercase letters"),
  settingsType: z.enum(wireNames("settingsType")),
};

function checkCrawlInputs({ crawlRate, crawlBoostEnabled }: ToolArgs): void {
  if (crawlRate === undefined && crawlBoostEnabled === undefined) {
    throw new Error("Give crawlRate, crawlBoostEnabled, or both.");
  }
}

/** Bing replaces all settings, so the values that the user did not give come from Bing. */
async function prepareCrawlSettings(args: ToolArgs): Promise<WriteRequest> {
  const siteUrl = String(args.siteUrl);
  const current = asRecord(
    await readBingOperation({ method: "GetCrawlSettings", params: { siteUrl } }),
    "crawl settings",
  );
  const before = {
    crawlRate: current.crawlRate,
    crawlBoostEnabled: current.crawlBoostEnabled,
  };
  const after = {
    crawlRate: args.crawlRate ?? current.crawlRate,
    crawlBoostEnabled: args.crawlBoostEnabled ?? current.crawlBoostEnabled,
  };
  const crawlSettings = wireObject("CrawlSettings", {
    CrawlBoostAvailable: current.crawlBoostAvailable,
    CrawlBoostEnabled: after.crawlBoostEnabled,
    CrawlRate: after.crawlRate,
  });
  return { body: { siteUrl, crawlSettings }, before, after };
}

/** Blocking a whole site root from results needs a second confirmation. */
function checkFullRemoval(args: ToolArgs): void {
  const path = new URL(String(args.url)).pathname;
  const sitePath = new URL(String(args.siteUrl)).pathname;
  const removesSite =
    args.entityType === "directory" &&
    args.requestType === "fullRemoval" &&
    (path === "/" || path === sitePath);
  if (removesSite && args.confirmFullSiteRemoval !== true) {
    throw new Error("This removes the whole site from Bing. Set confirmFullSiteRemoval to true.");
  }
}

function prepareBlockedUrl(args: ToolArgs): WriteRequest {
  const blockedUrl = wireObject("BlockedUrl", {
    // Bing needs a date, so the request sends the current time.
    Date: toWireDate(Date.now()),
    EntityType: wireNumber("entityType", args.entityType),
    RequestType: wireNumber("requestType", args.requestType),
    Url: args.url,
  });
  return { body: { siteUrl: args.siteUrl, blockedUrl } };
}

function prepareRegion(args: ToolArgs): WriteRequest {
  const settings = wireObject("CountryRegionSettings", {
    Date: toWireDate(Date.now()),
    TwoLetterIsoCountryCode: args.countryCode,
    Type: wireNumber("settingsType", args.settingsType),
    Url: args.url,
  });
  return { body: { siteUrl: args.siteUrl, settings } };
}

function preparePreviewBlock({ siteUrl, url, reason }: ToolArgs): WriteRequest {
  return { body: { siteUrl, url, reason: wireNumber("reason", reason) } };
}

function prepareDeepLinkUpdate(args: ToolArgs): WriteRequest {
  const { confirmSiteUrl: _confirmation, ...body } = args;
  return { body: { ...body, weight: wireNumber("weight", args.weight) } };
}

function prepareParameter({ siteUrl, parameter, enabled }: ToolArgs): WriteRequest {
  const state = enabled === undefined ? {} : { isEnabled: enabled };
  return { body: { siteUrl, queryParameter: parameter, ...state } };
}

export const SETTINGS_WRITE_TOOLS: readonly BingWriteTool[] = [
  {
    name: "bing_update_crawl_settings",
    title: "Bing Update Crawl Settings",
    description: "Change the crawl rate or crawl boost. A low rate slows how Bing reads the site.",
    kind: "change",
    method: "SaveCrawlSettings",
    inputs: {
      ...SITE,
      crawlRate: z.array(z.number().int().min(1).max(10)).length(HOURS).optional(),
      crawlBoostEnabled: z.boolean().optional(),
    },
    check: checkCrawlInputs,
    prepare: prepareCrawlSettings,
  },
  {
    name: "bing_add_connected_page",
    title: "Bing Add Connected Page",
    description: "Connect a page, for example a social profile, to the site.",
    kind: "add",
    method: "AddConnectedPage",
    inputs: { ...SITE, masterUrl: urlInput("URL of the page to connect") },
    idempotent: true,
  },
  {
    name: "bing_add_deep_link_block",
    title: "Bing Add Deep Link Block",
    description: "Block a deep link from Bing results.",
    kind: "change",
    method: "AddDeepLinkBlock",
    inputs: DEEP_LINK_BLOCK,
  },
  {
    name: "bing_remove_deep_link_block",
    title: "Bing Remove Deep Link Block",
    description: "Remove a deep link block.",
    kind: "change",
    method: "RemoveDeepLinkBlock",
    inputs: DEEP_LINK_BLOCK,
  },
  {
    name: "bing_update_deep_link",
    title: "Bing Update Deep Link",
    description: "Deprecated: set the weight of a deep link. Bing can reject this call.",
    kind: "change",
    method: "UpdateDeepLink",
    inputs: {
      ...SITE,
      algoUrl: urlInput("Algorithm URL on the site"),
      deepLink: urlInput("Deep link URL on the site"),
      weight: z.enum(wireNames("weight")),
    },
    prepare: prepareDeepLinkUpdate,
  },
  {
    name: "bing_add_blocked_url",
    title: "Bing Add Blocked URL",
    description: "Block a page or directory from Bing results. This removes content from results.",
    kind: "change",
    method: "AddBlockedUrl",
    inputs: { ...BLOCKED_URL, confirmFullSiteRemoval: z.boolean().optional() },
    check: checkFullRemoval,
    prepare: prepareBlockedUrl,
  },
  {
    name: "bing_remove_blocked_url",
    title: "Bing Remove Blocked URL",
    description: "Remove a URL block.",
    kind: "change",
    method: "RemoveBlockedUrl",
    inputs: BLOCKED_URL,
    prepare: prepareBlockedUrl,
  },
  {
    name: "bing_add_page_preview_block",
    title: "Bing Add Page Preview Block",
    description: "Stop Bing from showing a preview of a page.",
    kind: "change",
    method: "AddPagePreviewBlock",
    inputs: { ...SITE_AND_URL, reason: z.enum(wireNames("reason")) },
    prepare: preparePreviewBlock,
  },
  {
    name: "bing_remove_page_preview_block",
    title: "Bing Remove Page Preview Block",
    description: "Remove a page preview block.",
    kind: "change",
    method: "RemovePagePreviewBlock",
    inputs: SITE_AND_URL,
  },
  {
    name: "bing_add_country_region_settings",
    title: "Bing Add Country Region Settings",
    description: "Target a URL at a country. This changes where Bing shows it.",
    kind: "change",
    method: "AddCountryRegionSettings",
    inputs: REGION,
    prepare: prepareRegion,
  },
  {
    name: "bing_remove_country_region_settings",
    title: "Bing Remove Country Region Settings",
    description: "Remove a country setting.",
    kind: "change",
    method: "RemoveCountryRegionSettings",
    inputs: REGION,
    prepare: prepareRegion,
  },
  {
    name: "bing_add_query_parameter",
    title: "Bing Add Query Parameter",
    description: "Tell Bing to ignore a URL query parameter. This can change which URLs it keeps.",
    kind: "change",
    method: "AddQueryParameter",
    inputs: { ...SITE, parameter: parameterInput },
    prepare: prepareParameter,
  },
  {
    name: "bing_remove_query_parameter",
    title: "Bing Remove Query Parameter",
    description: "Remove a URL query parameter rule.",
    kind: "change",
    method: "RemoveQueryParameter",
    inputs: { ...SITE, parameter: parameterInput },
    prepare: prepareParameter,
  },
  {
    name: "bing_set_query_parameter_state",
    title: "Bing Set Query Parameter State",
    description: "Turn a URL query parameter rule on or off.",
    kind: "change",
    method: "EnableDisableQueryParameter",
    inputs: { ...SITE, parameter: parameterInput, enabled: z.boolean() },
    prepare: prepareParameter,
  },
];
