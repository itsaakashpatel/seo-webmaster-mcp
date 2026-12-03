import { isRecord } from "../../core/guards.js";
import { fieldList, markdownTable } from "../../core/markdown.js";
import { UNTRUSTED_NOTICE } from "../../core/untrusted.js";

export interface ListData extends Record<string, unknown> {
  readonly items: readonly Record<string, unknown>[];
  readonly total: number;
  readonly offset: number;
  readonly nextOffset: number | null;
}

/** Shows a string as code, so that Markdown in untrusted data has no effect. */
function formatValue(value: unknown): string {
  if (value === null || value === undefined) {
    return "-";
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return `\`${text.replaceAll("`", "'")}\``;
}

function renderTable(rows: readonly Record<string, unknown>[]): string {
  const headers = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  return markdownTable(
    headers,
    rows.map((row) => headers.map((header) => formatValue(row[header]))),
  );
}

function renderField(label: string, value: unknown): string[] {
  if (Array.isArray(value) && value.every(isRecord)) {
    return value.length > 0 ? [`\n**${label}**`, renderTable(value)] : [`- **${label}:** none`];
  }
  if (typeof value === "string" && value.includes("\n")) {
    return [`\n**${label}**`, "````", value.replaceAll("````", "'''"), "````"];
  }
  return fieldList([[label, formatValue(value)]]);
}

export function renderList(title: string, data: ListData): string {
  const next = data.nextOffset === null ? "" : ` Next offset: ${data.nextOffset}.`;
  return [
    UNTRUSTED_NOTICE,
    `\n### ${title}`,
    `Showing ${data.items.length} of ${data.total} rows from offset ${data.offset}.${next}\n`,
    data.items.length > 0 ? renderTable(data.items) : "No rows.",
  ].join("\n");
}

export function renderResultPage(
  title: string,
  items: readonly Record<string, unknown>[],
  resultPage: number,
): string {
  return [
    UNTRUSTED_NOTICE,
    `\n### ${title}`,
    `Result page ${resultPage}: ${items.length} rows.\n`,
    items.length > 0 ? renderTable(items) : "No rows.",
  ].join("\n");
}

export function renderRecord(title: string, record: Record<string, unknown> | null): string {
  const body = record
    ? Object.entries(record).flatMap(([label, value]) => renderField(label, value))
    : ["No data."];
  return [UNTRUSTED_NOTICE, `\n### ${title}`, ...body].join("\n");
}
