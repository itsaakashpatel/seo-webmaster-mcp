import { asFiniteNumber, asString } from "../guards.js";
import { parseHttpUrl } from "../urls.js";

type LinkRecord = Readonly<Record<string, unknown>>;

function countBy(values: readonly string[], label: string): Record<string, string | number>[] {
  return [...Map.groupBy(values, (value) => value)]
    .map(([value, group]) => ({ [label]: value, links: group.length }))
    .toSorted((a, b) => Number(b.links) - Number(a.links));
}

/** The host name of a linking URL, without `www.`. */
function toDomain(url: string): string {
  return parseHttpUrl(url)?.hostname.replace(/^www\./, "") ?? "unknown";
}

export function groupByDomain(details: readonly LinkRecord[]): Record<string, string | number>[] {
  return countBy(
    details.map((detail) => toDomain(asString(detail.url, ""))),
    "domain",
  );
}

export function groupByAnchor(details: readonly LinkRecord[]): Record<string, string | number>[] {
  return countBy(
    details.map((detail) => asString(detail.anchorText, "")),
    "anchorText",
  );
}

export function rankByLinkCount(links: readonly LinkRecord[]): LinkRecord[] {
  return links.toSorted((a, b) => asFiniteNumber(b.count, 0) - asFiniteNumber(a.count, 0));
}
