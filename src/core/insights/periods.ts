import type { Period, PeriodPair } from "./types.js";

const DAY_MS = 86_400_000;
const WEEK_DAYS = 7;

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export function isInPeriod(date: string, period: Period): boolean {
  return date >= period.startDate && date <= period.endDate;
}

/** Two periods of `days` days. The current one ends on `endDate`. */
export function dailyPeriods(endDate: string, days: number): PeriodPair {
  const startDate = addDays(endDate, 1 - days);
  return {
    current: { startDate, endDate },
    previous: { startDate: addDays(startDate, -days), endDate: addDays(startDate, -1) },
    weeks: null,
  };
}

/**
 * Two periods of whole weeks. `startDate` and `endDate` are the dates of the first and last weekly
 * bucket in each period. `days` is rounded down to full weeks.
 */
export function weeklyPeriods(newestBucket: string, days: number): PeriodPair {
  const weeks = Math.floor(days / WEEK_DAYS);
  const span = weeks * WEEK_DAYS;
  const bucketPeriod = (endDate: string): Period => ({
    startDate: addDays(endDate, WEEK_DAYS - span),
    endDate,
  });
  return {
    current: bucketPeriod(newestBucket),
    previous: bucketPeriod(addDays(newestBucket, -span)),
    weeks,
  };
}

/** The days that the weekly buckets of a period cover. A bucket ends on its date. */
export function coveredDays(period: Period): Period {
  return { startDate: addDays(period.startDate, 1 - WEEK_DAYS), endDate: period.endDate };
}
