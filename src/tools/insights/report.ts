import { z } from "zod";
import { isRecord } from "../../core/guards.js";
import type { DataStatus, Period } from "../../core/insights/types.js";
import { fieldList } from "../../core/markdown.js";
import type { Page } from "../../core/paging.js";
import { okStructured, type ToolResult } from "../../core/responses.js";
import { sanitizeValue, UNTRUSTED_NOTICE } from "../../core/untrusted.js";
import { formatValue, renderTable } from "../bing/render.js";

type Row = Record<string, unknown>;

export interface InsightReport {
  readonly title: string;
  readonly engine: string;
  readonly siteUrl: string;
  readonly periods: ReadonlyArray<Period & { readonly name: string }>;
  readonly warnings: readonly string[];
  readonly verify: readonly string[];
  readonly status: DataStatus;
  readonly summary?: Row;
  readonly lists: Readonly<Record<string, Page<object>>>;
}

export const INSIGHT_OUTPUT = {
  engine: z.string(),
  siteUrl: z.string(),
  dataStatus: z.enum(["complete", "partial", "capped", "insufficient"]),
  periods: z.array(z.object({ name: z.string(), startDate: z.string(), endDate: z.string() })),
  warnings: z.array(z.string()),
  verify: z.array(z.string()),
  summary: z.record(z.string(), z.unknown()).nullable(),
  lists: z.record(
    z.string(),
    z.object({
      items: z.array(z.record(z.string(), z.unknown())),
      total: z.number(),
      offset: z.number(),
      nextOffset: z.number().nullable(),
    }),
  ),
};

const NOTHING_FOUND = "No results matched the rules.";
const NOTHING_IN_PARTIAL_DATA = "No results in the data that was read. The data is not complete.";

export interface StatusFlags {
  readonly insufficient?: boolean;
  readonly partial?: boolean;
  readonly capped?: boolean;
}

export function resolveStatus({ insufficient, partial, capped }: StatusFlags): DataStatus {
  const order: ReadonlyArray<readonly [boolean | undefined, DataStatus]> = [
    [insufficient, "insufficient"],
    [partial, "partial"],
    [capped, "capped"],
  ];
  return order.find(([applies]) => applies)?.[1] ?? "complete";
}

/** Turns `{ current: { clicks } }` into `current.clicks`, so that a table can show it. */
function flatten(row: Row, prefix = ""): Row {
  return Object.fromEntries(
    Object.entries(row).flatMap(([key, value]) => {
      const name = `${prefix}${key}`;
      return isRecord(value)
        ? Object.entries(flatten(value, `${name}.`))
        : [[name, typeof value === "number" ? Number(value.toFixed(4)) : value]];
    }),
  );
}

function renderSection([name, page]: [string, Page<object>]): string[] {
  const next = page.nextOffset === null ? "" : ` Next offset: ${page.nextOffset}.`;
  const rows = page.items.filter(isRecord).map((row) => flatten(row));
  return [
    `\n#### ${name}`,
    `Showing ${page.items.length} of ${page.total}.${next}`,
    ...(rows.length > 0 ? [renderTable(rows)] : []),
  ];
}

function renderReport(report: InsightReport): string {
  const { summary, lists, status } = report;
  const empty = status !== "insufficient" && Object.values(lists).every((page) => page.total === 0);
  const emptyText = status === "complete" ? NOTHING_FOUND : NOTHING_IN_PARTIAL_DATA;
  return [
    UNTRUSTED_NOTICE,
    `\n### ${report.title}`,
    ...fieldList([
      ["Engine", report.engine],
      ["Site", formatValue(report.siteUrl)],
      ["Data status", status],
    ]),
    ...report.periods.map((p) => `- **${p.name} period:** ${p.startDate} to ${p.endDate}`),
    ...report.warnings.map((warning) => `- **Warning:** ${warning}`),
    ...(summary
      ? [
          "\n#### Summary",
          renderTable(Object.entries(flatten(summary)).map(([field, value]) => ({ field, value }))),
        ]
      : []),
    ...Object.entries(lists).flatMap(renderSection),
    ...(empty ? [`\n${emptyText}`] : []),
    "\n#### How to verify",
    ...report.verify.map((step) => `- ${step}`),
  ].join("\n");
}

export function toInsightResult(report: InsightReport): ToolResult {
  const { title: _title, status, summary, lists, ...rest } = report;
  const cleanLists = sanitizeValue(lists) as InsightReport["lists"];
  const cleanSummary = summary ? (sanitizeValue(summary) as Row) : undefined;
  return okStructured(renderReport({ ...report, summary: cleanSummary, lists: cleanLists }), {
    ...rest,
    dataStatus: status,
    summary: cleanSummary ?? null,
    lists: cleanLists,
  });
}
