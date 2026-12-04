import { asFiniteNumber, asString } from "../guards.js";
import { isInPeriod } from "./periods.js";
import type { Period, PeriodPair } from "./types.js";

type CrawlRecord = Readonly<Record<string, unknown>>;

const TOTAL_FIELDS = [
  "crawledPages",
  "crawlErrors",
  "code2xx",
  "code301",
  "code302",
  "code4xx",
  "code5xx",
  "blockedByRobotsTxt",
  "containsMalware",
] as const;

const EXAMPLES_PER_ISSUE = 3;

function dayOf(record: CrawlRecord): string {
  return asString(record.date, "").slice(0, 10);
}

export function newestDay(records: readonly CrawlRecord[]): string | undefined {
  return records.map(dayOf).filter(Boolean).toSorted().at(-1);
}

export function oldestDay(records: readonly CrawlRecord[]): string | undefined {
  return records.map(dayOf).filter(Boolean).toSorted()[0];
}

function totals(records: readonly CrawlRecord[], period: Period): Record<string, number> {
  const inside = records.filter((record) => isInPeriod(dayOf(record), period));
  return Object.fromEntries(
    TOTAL_FIELDS.map((field) => [
      field,
      inside.reduce((sum, record) => sum + asFiniteNumber(record[field], 0), 0),
    ]),
  );
}

/** Totals of both periods and the newest index values, which are never added up. */
export function summarizeCrawl(
  records: readonly CrawlRecord[],
  periods: PeriodPair,
): Record<string, unknown> {
  const current = totals(records, periods.current);
  const previous = totals(records, periods.previous);
  const latest = records.find((record) => dayOf(record) === periods.current.endDate);
  return {
    current,
    previous,
    change: Object.fromEntries(
      TOTAL_FIELDS.map((field) => [field, (current[field] ?? 0) - (previous[field] ?? 0)]),
    ),
    inIndex: latest?.inIndex ?? null,
    inLinks: latest?.inLinks ?? null,
  };
}

/** For each issue name: the number of URLs and the URLs with the most inbound links. */
export function groupIssues(records: readonly CrawlRecord[]): Record<string, unknown>[] {
  const pairs = records.flatMap((record) =>
    (Array.isArray(record.issues) ? record.issues : []).map((issue) => ({
      issue: String(issue),
      url: asString(record.url, ""),
      inLinks: asFiniteNumber(record.inLinks, 0),
    })),
  );
  return [...Map.groupBy(pairs, (pair) => pair.issue)]
    .map(([issue, group]) => ({
      issue,
      urlCount: group.length,
      examples: group
        .toSorted((a, b) => b.inLinks - a.inLinks)
        .slice(0, EXAMPLES_PER_ISSUE)
        .map((pair) => pair.url),
    }))
    .toSorted((a, b) => b.urlCount - a.urlCount);
}
