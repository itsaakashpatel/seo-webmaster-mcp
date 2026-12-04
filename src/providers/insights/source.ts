import type { ComparedRows, Metrics, PeriodPair } from "../../core/insights/types.js";

export type InsightDimension = "query" | "page";

export interface PeriodTotals {
  readonly current: Metrics;
  readonly previous: Metrics;
}

/** The data that the insight tools need from one engine, for one site and one tool call. */
export interface InsightSource {
  /** Returns `null` when the data does not cover both periods. */
  periods(days: number): Promise<PeriodPair | null>;
  totals(periods: PeriodPair): Promise<PeriodTotals>;
  rows(dimension: InsightDimension, periods: PeriodPair): Promise<ComparedRows>;
  pageQueries(page: string, periods: PeriodPair): Promise<ComparedRows>;
}
