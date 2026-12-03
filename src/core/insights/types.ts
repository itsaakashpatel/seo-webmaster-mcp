export interface Metrics {
  readonly clicks: number;
  readonly impressions: number;
  readonly ctr: number;
  /** `null` when the engine has no position. */
  readonly position: number | null;
}

export interface MetricRow {
  readonly key: string;
  readonly metrics: Metrics;
  /** The number of weekly rows behind a Bing value. `null` for daily data. */
  readonly weeks: number | null;
}

export interface Period {
  readonly startDate: string;
  readonly endDate: string;
}

export interface PeriodPair {
  readonly current: Period;
  readonly previous: Period;
  /** The number of weekly buckets in each period, or `null` for daily data. */
  readonly weeks: number | null;
}

export interface ComparedRows {
  readonly current: readonly MetricRow[];
  readonly previous: readonly MetricRow[];
  readonly capped: boolean;
  /** Source rows that had no key or date. */
  readonly skipped: number;
}

export type DataStatus = "complete" | "partial" | "capped" | "insufficient";
