import type { searchconsole_v1 } from "googleapis";
import { totalMetrics } from "../../core/insights/metrics.js";
import { addDays, dailyPeriods } from "../../core/insights/periods.js";
import type { ComparedRows, MetricRow, Metrics, Period } from "../../core/insights/types.js";
import { getSearchConsoleClient, withGoogleErrors } from "../google/auth.js";
import { toAnalyticsRow } from "../google/mappers.js";
import type { InsightSource } from "./source.js";

const GOOGLE_MAX_ROWS = 25_000;
// Final data is a few days old. This window only has to contain the newest final date.
const NEWEST_DATE_WINDOW_DAYS = 14;

type RequestBody = searchconsole_v1.Schema$SearchAnalyticsQueryRequest;

/** Search Console dates are Pacific Time. */
function pacificToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
}

function query(siteUrl: string, requestBody: RequestBody): Promise<MetricRow[]> {
  return withGoogleErrors(async () => {
    const res = await getSearchConsoleClient().searchanalytics.query({
      siteUrl,
      requestBody: { dataState: "final", type: "web", ...requestBody },
    });
    return (res.data.rows ?? []).map(toAnalyticsRow).map(({ keys, ...metrics }) => ({
      key: keys[0] ?? "",
      metrics,
      weeks: null,
    }));
  });
}

async function periodTotals(siteUrl: string, period: Period): Promise<Metrics> {
  const [total] = await query(siteUrl, { ...period });
  return total?.metrics ?? totalMetrics([]);
}

async function comparedRows(
  siteUrl: string,
  periods: { current: Period; previous: Period },
  body: RequestBody,
): Promise<ComparedRows> {
  const request = { rowLimit: GOOGLE_MAX_ROWS, ...body };
  // In sequence, so that parallel page requests stay inside the limit of the caller.
  const current = await query(siteUrl, { ...request, ...periods.current });
  const previous = await query(siteUrl, { ...request, ...periods.previous });
  const capped = [current, previous].some((rows) => rows.length === GOOGLE_MAX_ROWS);
  return { current, previous, capped, skipped: 0 };
}

export function createGoogleSource(siteUrl: string): InsightSource {
  return {
    async periods(days) {
      const today = pacificToday();
      const dates = await query(siteUrl, {
        dimensions: ["date"],
        startDate: addDays(today, -NEWEST_DATE_WINDOW_DAYS),
        endDate: today,
      });
      const newest = dates
        .map((row) => row.key)
        .toSorted()
        .at(-1);
      return newest ? dailyPeriods(newest, days) : null;
    },
    async totals(periods) {
      const [current, previous] = await Promise.all([
        periodTotals(siteUrl, periods.current),
        periodTotals(siteUrl, periods.previous),
      ]);
      return { current, previous };
    },
    rows: (dimension, periods) => comparedRows(siteUrl, periods, { dimensions: [dimension] }),
    pageQueries: (page, periods) =>
      comparedRows(siteUrl, periods, {
        dimensions: ["query"],
        dimensionFilterGroups: [
          { filters: [{ dimension: "page", operator: "equals", expression: page }] },
        ],
      }),
  };
}
