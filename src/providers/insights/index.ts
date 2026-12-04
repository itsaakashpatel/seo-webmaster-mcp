import type { QueryEngineType } from "../../core/types.js";
import { isBingConfigured } from "../bing/auth.js";
import { isGoogleConfigured } from "../google/auth.js";
import { createBingSource } from "./bing.js";
import { createGoogleSource } from "./google.js";
import type { InsightSource } from "./source.js";

const SOURCES: Readonly<Record<QueryEngineType, (siteUrl: string) => InsightSource>> = {
  google: createGoogleSource,
  bing: createBingSource,
};

/** Google, unless Bing is the only configured engine. */
export function defaultEngine(): QueryEngineType {
  return !isGoogleConfigured() && isBingConfigured() ? "bing" : "google";
}

export function createInsightSource(engine: QueryEngineType, siteUrl: string): InsightSource {
  return SOURCES[engine](siteUrl);
}
