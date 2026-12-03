import type { MetricRow, Metrics } from "./types.js";

export interface Change {
  readonly clicks: number;
  readonly impressions: number;
  readonly ctr: number | null;
  readonly position: number | null;
}

export interface ChangedRow {
  readonly key: string;
  readonly current: Metrics;
  readonly previous: Metrics;
  readonly change: Change;
}

export interface OneSidedRow {
  readonly key: string;
  readonly current: Metrics | null;
  readonly previous: Metrics | null;
}

export interface Comparison {
  readonly changed: readonly ChangedRow[];
  readonly lost: readonly OneSidedRow[];
  readonly added: readonly OneSidedRow[];
}

const MIN_PREVIOUS_CLICKS = 10;
const MIN_LOST_CLICKS = 5;
const MIN_LOSS_RATIO = 0.2;

/** `comparable` is false when CTR and position would mislead, so their change stays `null`. */
export function toChange(current: Metrics, previous: Metrics, comparable: boolean): Change {
  const hasPositions = current.position !== null && previous.position !== null;
  return {
    clicks: current.clicks - previous.clicks,
    impressions: current.impressions - previous.impressions,
    ctr: comparable ? current.ctr - previous.ctr : null,
    position:
      comparable && hasPositions ? Number(current.position) - Number(previous.position) : null,
  };
}

function hasEveryWeek(row: MetricRow, weeks: number | null): boolean {
  return weeks === null || row.weeks === weeks;
}

function byClicks(a: MetricRow, b: MetricRow): number {
  return b.metrics.clicks - a.metrics.clicks;
}

/** Splits the rows into rows of both periods, `lost` rows and new rows. No value is invented. */
export function compareRows(
  current: readonly MetricRow[],
  previous: readonly MetricRow[],
  weeks: number | null,
): Comparison {
  const before = new Map(previous.map((row) => [row.key, row]));
  const now = new Set(current.map((row) => row.key));
  const changed = current.flatMap((row): ChangedRow[] => {
    const old = before.get(row.key);
    if (!old) {
      return [];
    }
    const comparable = hasEveryWeek(row, weeks) && hasEveryWeek(old, weeks);
    const change = toChange(row.metrics, old.metrics, comparable);
    return [{ key: row.key, current: row.metrics, previous: old.metrics, change }];
  });
  return {
    changed: changed.toSorted((a, b) => Math.abs(b.change.clicks) - Math.abs(a.change.clicks)),
    lost: previous
      .filter((row) => !now.has(row.key))
      .toSorted(byClicks)
      .map((row) => ({ key: row.key, current: null, previous: row.metrics })),
    added: current
      .filter((row) => !before.has(row.key))
      .toSorted(byClicks)
      .map((row) => ({ key: row.key, current: row.metrics, previous: null })),
  };
}

function isDecline({ previous, change }: ChangedRow): boolean {
  const loss = -change.clicks;
  return (
    previous.clicks >= MIN_PREVIOUS_CLICKS &&
    loss >= MIN_LOST_CLICKS &&
    loss / previous.clicks >= MIN_LOSS_RATIO
  );
}

export interface Declines {
  readonly declined: readonly ChangedRow[];
  readonly lost: readonly OneSidedRow[];
}

export function findDeclines({ changed, lost }: Comparison): Declines {
  return {
    declined: changed.filter(isDecline).toSorted((a, b) => a.change.clicks - b.change.clicks),
    lost: lost.filter((row) => (row.previous?.clicks ?? 0) >= MIN_PREVIOUS_CLICKS),
  };
}
