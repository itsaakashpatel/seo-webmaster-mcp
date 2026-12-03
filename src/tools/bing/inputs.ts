import { z } from "zod";
import { isHttpUrl } from "../../core/urls.js";
import { siteUrlSchema } from "../shared.js";

export function urlInput(description: string): z.ZodType<string> {
  return z.string().trim().refine(isHttpUrl, "Use a full http(s) URL").describe(description);
}

function dateInput(description: string): z.ZodType<string> {
  return z.iso.date("Use YYYY-MM-DD").describe(description);
}

export const SITE = { siteUrl: siteUrlSchema };
export const SITE_AND_URL = { ...SITE, url: urlInput("Full URL on the site") };
export const PAGE_URL = urlInput("Full URL of the page");
export const QUERY = z.string().trim().min(1).describe("Search query");
export const RESULT_PAGE = z
  .number()
  .int()
  .min(0)
  .default(0)
  .describe("Bing result page number, from 0");

export const MARKET = {
  query: QUERY,
  country: z
    .string()
    .regex(/^[a-z]{2}$/, "Use two lowercase letters")
    .describe("Country, e.g. us"),
  language: z
    .string()
    .regex(/^[a-z]{2}-[A-Z]{2}$/, "Use a language and region")
    .describe("Language and region, e.g. en-US"),
};

export const DATE_RANGE = {
  startDate: dateInput("Start date, YYYY-MM-DD"),
  endDate: dateInput("End date, YYYY-MM-DD"),
};
