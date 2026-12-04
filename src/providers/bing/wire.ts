/**
 * The request formats of Bing: type names, `PascalCase` fields, numbers for names, and WCF dates.
 * Each table maps the names that a user gives to the numbers that Bing expects.
 */
export const WIRE_NUMBERS = {
  moveScope: { domain: 0, host: 1, directory: 2 },
  moveType: { local: 0, global: 1 },
  entityType: { page: 0, directory: 1 },
  requestType: { cacheOnly: 0, fullRemoval: 1 },
  reason: { adultContent: 1, copyright: 2, illegalContent: 3, other: 4 },
  settingsType: { page: 0, directory: 1, domain: 2, subdomain: 3 },
  role: { administrator: 0, readOnly: 1, readWrite: 2 },
  weight: { disabled: 0, low: 1, normal: 2, high: 3 },
  dynamicServing: { none: 0, pcLaptop: 1, mobile: 2, amp: 3, tablet: 4, nonVisualBrowser: 5 },
  crawlDate: { any: 0, lastWeek: 1, lastTwoWeeks: 2, lastThreeWeeks: 4 },
  discoveredDate: { any: 0, lastWeek: 1, lastMonth: 2 },
  docFlags: { any: 0, blockedByRobotsTxt: 1, malware: 2 },
  httpCode: { any: 0, "2xx": 1, "3xx": 2, "301": 4, "302": 8, "4xx": 16, "5xx": 32, other: 64 },
} as const;

export type WireField = keyof typeof WIRE_NUMBERS;

/** The accepted names of one field, in the form that `z.enum` needs. */
export function wireNames<F extends WireField>(
  field: F,
): Array<keyof (typeof WIRE_NUMBERS)[F] & string> {
  // `Object.keys` loses the key type. The keys of a constant table are exactly its names.
  return Object.keys(WIRE_NUMBERS[field]) as Array<keyof (typeof WIRE_NUMBERS)[F] & string>;
}

export function wireNumber(field: WireField, name: unknown): number {
  const numbers: Readonly<Record<string, number>> = WIRE_NUMBERS[field];
  const number = numbers[String(name)];
  if (number === undefined) {
    throw new Error(`Unknown ${field} value "${String(name)}".`);
  }
  return number;
}

export function toWireDate(epochMs: number): string {
  return `/Date(${epochMs}+0000)/`;
}

export function wireObject(
  name: string,
  fields: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  return { __type: `${name}:#Microsoft.Bing.Webmaster.Api`, ...fields };
}
