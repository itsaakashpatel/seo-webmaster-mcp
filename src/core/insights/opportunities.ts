import type { MetricRow } from "./types.js";

export const OPPORTUNITY_TYPES = ["low_ctr", "striking_distance"] as const;
export type OpportunityType = (typeof OPPORTUNITY_TYPES)[number];

export interface Opportunity {
  readonly key: string;
  readonly type: OpportunityType;
  readonly clicks: number;
  readonly impressions: number;
  readonly ctr: number;
  readonly position: number;
  /** Only for `low_ctr`. */
  readonly medianCtr: number | null;
}

interface PlacedRow {
  readonly key: string;
  readonly clicks: number;
  readonly impressions: number;
  readonly ctr: number;
  readonly position: number;
}

const PAGE_ONE_END = 10;
const STRIKING_END = 20;
const MIN_PEERS = 5;

function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? 0;
  return sorted.length % 2 === 1 ? upper : ((sorted[middle - 1] ?? 0) + upper) / 2;
}

/** The position rounded half up. */
function bucketOf(row: PlacedRow): number {
  return Math.floor(row.position + 0.5);
}

function medianCtrByBucket(rows: readonly PlacedRow[]): ReadonlyMap<number, number> {
  const pageOne = rows.filter((row) => row.position <= PAGE_ONE_END);
  return new Map(
    [...Map.groupBy(pageOne, bucketOf)]
      .filter(([, peers]) => peers.length >= MIN_PEERS)
      .map(([bucket, peers]) => [bucket, median(peers.map((peer) => peer.ctr))]),
  );
}

function classify(row: PlacedRow, medians: ReadonlyMap<number, number>): Opportunity[] {
  if (row.position > PAGE_ONE_END) {
    const striking = row.position <= STRIKING_END;
    return striking ? [{ ...row, type: "striking_distance", medianCtr: null }] : [];
  }
  const medianCtr = medians.get(bucketOf(row));
  return medianCtr !== undefined && row.ctr < medianCtr / 2
    ? [{ ...row, type: "low_ctr", medianCtr }]
    : [];
}

/** Results to review, ordered by impressions, then by key. */
export function findOpportunities(
  rows: readonly MetricRow[],
  minImpressions: number,
): Opportunity[] {
  const placed = rows.flatMap(({ key, metrics }): PlacedRow[] =>
    metrics.position !== null && metrics.impressions >= minImpressions
      ? [{ ...metrics, key, position: metrics.position }]
      : [],
  );
  const medians = medianCtrByBucket(placed);
  return placed
    .flatMap((row) => classify(row, medians))
    .toSorted((a, b) => b.impressions - a.impressions || a.key.localeCompare(b.key));
}
