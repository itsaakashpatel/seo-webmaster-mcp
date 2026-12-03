import { SERVER_NAME } from "../core/constants.js";
import { isRecord } from "../core/guards.js";
import { parseHttpUrl } from "../core/urls.js";
import { GROUP_RISK, type ApprovalGroup } from "./groups.js";

export const MAX_VALUE_CHARS = 200;
export const MAX_LISTED_ITEMS = 10;

/** Inputs that never appear in a dialog: secrets and confirmation flags. */
const HIDDEN_INPUTS = new Set([
  "authenticationCode",
  "key",
  "confirmSiteUrl",
  "confirmFullSiteRemoval",
]);

// Control characters, line breaks, and characters that hide or reorder text. Code points are
// compared as numbers, so no invisible character appears in this file.
const UNSAFE_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x0000, 0x001f],
  [0x007f, 0x009f],
  [0x200b, 0x200f],
  [0x2028, 0x202e],
  [0x2066, 0x2069],
  [0xfeff, 0xfeff],
];

function isSafeChar(char: string): boolean {
  const point = char.codePointAt(0) ?? 0;
  return !UNSAFE_RANGES.some(([low, high]) => point >= low && point <= high);
}

/** One line of at most 200 characters. A cut value ends with `…`. */
export function cleanValue(text: string): string {
  const clean = Array.from(text).filter(isSafeChar).join("");
  return clean.length <= MAX_VALUE_CHARS ? clean : `${clean.slice(0, MAX_VALUE_CHARS - 1)}…`;
}

function formatScalar(value: unknown): string {
  if (typeof value === "string") {
    return cleanValue(value);
  }
  if (value === null || value === undefined) {
    return "-";
  }
  return cleanValue(typeof value === "object" ? JSON.stringify(value) : String(value));
}

/** A list shows its count and its first 10 items. */
export function formatDialogValue(value: unknown): string {
  if (!Array.isArray(value)) {
    return formatScalar(value);
  }
  const shown = value.slice(0, MAX_LISTED_ITEMS).map(formatScalar).join(", ");
  const more = value.length > MAX_LISTED_ITEMS ? `, first ${MAX_LISTED_ITEMS}` : "";
  return `${value.length} items${more}: ${shown}`;
}

/** The inputs that the dialog shows, in the order of the call. */
export function visibleFields(args: Readonly<Record<string, unknown>>): Array<[string, unknown]> {
  return Object.entries(args).filter(
    ([name, value]) => !HIDDEN_INPUTS.has(name) && value !== undefined && name !== "siteUrl",
  );
}

export interface DialogContent {
  readonly tool: string;
  readonly group: ApprovalGroup;
  readonly siteLabel: string;
  readonly fields: ReadonlyArray<readonly [string, unknown]>;
  readonly before?: Record<string, unknown>;
  readonly after?: Record<string, unknown>;
}

function changeLines(label: string, values: Record<string, unknown> | undefined): string[] {
  if (!isRecord(values)) {
    return [];
  }
  return [`${label}: ${formatDialogValue(values)}`];
}

/** The server writes all of this text. The agent adds no text of its own. */
export function renderDialogMessage(content: DialogContent): string {
  return [
    `${SERVER_NAME} wants to run ${content.tool}`,
    `Risk: ${GROUP_RISK[content.group]}`,
    `Site: ${cleanValue(content.siteLabel)}`,
    ...content.fields.map(([name, value]) => `${cleanValue(name)}: ${formatDialogValue(value)}`),
    ...changeLines("Before", content.before),
    ...changeLines("After", content.after),
  ].join("\n");
}

/** The site key of a session approval: without a trailing slash, in lowercase. */
export function normalizeSite(siteUrl: string): string {
  return siteUrl.trim().replace(/\/+$/, "").toLowerCase();
}

export interface SiteInfo {
  readonly label: string;
  /** Empty when the call has more than one site. Then the dialog offers no session choice. */
  readonly sessionKey: string | undefined;
}

export function siteOfSiteUrl(siteUrl: string): SiteInfo {
  return { label: siteUrl, sessionKey: normalizeSite(siteUrl) };
}

/** A tool without `siteUrl` uses the host of its URLs. */
export function siteOfUrls(urls: readonly string[]): SiteInfo {
  const hosts = [
    ...new Set(urls.flatMap((url) => parseHttpUrl(url)?.hostname.toLowerCase() ?? [])),
  ];
  const [only] = hosts;
  return only !== undefined && hosts.length === 1
    ? { label: only, sessionKey: only }
    : { label: hosts.join(", ") || "unknown", sessionKey: undefined };
}
