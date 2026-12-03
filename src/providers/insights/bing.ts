import { asFiniteNumber, asRecordArray, asString } from "../../core/guards.js";
import { totalMetrics, type MetricSample } from "../../core/insights/metrics.js";
import { coveredDays, isInPeriod, weeklyPeriods } from "../../core/insights/periods.js";
import type { ComparedRows, MetricRow, Period, PeriodPair } from "../../core/insights/types.js";
import { readBingOperation } from "../bing/operations.js";
import type { InsightDimension, InsightSource } from "./source.js";

type BingRecord = Readonly<Record<string, unknown>>;

const METHODS: Readonly<Record<InsightDimension, string>> = {
  query: "GetQueryStats",
  page: "GetPageStats",
};

function dayOf(record: BingRecord): string {
  return asString(record.date, "").slice(0, 10);
}

// In page statistics, Bing puts the page URL in the `query` field.
function keyOf(record: BingRecord): string {
  return asString(record.query, "");
}

function toSample(record: BingRecord): MetricSample {
  const position = [record.avgImpressionPosition, record.avgClickPosition].find(
    (value) => typeof value === "number" && value > 0,
  );
  return {
    clicks: asFiniteNumber(record.clicks, 0),
    impressions: asFiniteNumber(record.impressions, 0),
    position: typeof position === "number" ? position : null,
  };
}

function aggregate(records: readonly BingRecord[], period: Period): MetricRow[] {
  const inside = records.filter((record) => isInPeriod(dayOf(record), period));
  return [...Map.groupBy(inside, keyOf)].map(([key, group]) => ({
    key,
    metrics: totalMetrics(group.map(toSample)),
    weeks: new Set(group.map(dayOf)).size,
  }));
}

function compare(records: readonly BingRecord[], periods: PeriodPair): ComparedRows {
  const usable = records.filter((record) => keyOf(record) !== "" && dayOf(record) !== "");
  return {
    current: aggregate(usable, periods.current),
    previous: aggregate(usable, periods.previous),
    capped: false,
    skipped: records.length - usable.length,
  };
}

export function createBingSource(siteUrl: string): InsightSource {
  // One tool call reads each list one time only.
  const cache = new Map<string, Promise<BingRecord[]>>();
  const read = (method: string, params: Record<string, string> = {}): Promise<BingRecord[]> => {
    const cacheKey = `${method} ${JSON.stringify(params)}`;
    const cached =
      cache.get(cacheKey) ??
      readBingOperation({ method, params: { siteUrl, ...params } }).then(asRecordArray);
    cache.set(cacheKey, cached);
    return cached;
  };

  return {
    async periods(days) {
      const dates = (await read(METHODS.query)).map(dayOf).filter(Boolean).toSorted();
      const oldest = dates[0];
      const newest = dates.at(-1);
      if (!oldest || !newest) {
        return null;
      }
      const periods = weeklyPeriods(newest, days);
      return oldest <= periods.previous.startDate ? periods : null;
    },
    async totals(periods) {
      // Rank and traffic rows are daily and have no position.
      const daily = await read("GetRankAndTrafficStats");
      const total = (period: Period) =>
        totalMetrics(
          daily
            .filter((record) => isInPeriod(dayOf(record), coveredDays(period)))
            .map((record) => ({ ...toSample(record), position: null })),
        );
      return { current: total(periods.current), previous: total(periods.previous) };
    },
    rows: async (dimension, periods) => compare(await read(METHODS[dimension]), periods),
    pageQueries: async (page, periods) =>
      compare(await read("GetPageQueryStats", { page }), periods),
  };
}
