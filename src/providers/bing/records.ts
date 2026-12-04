import { isRecord } from "../../core/guards.js";
import { parseBingDate } from "./mappers.js";

/** How to name the numbers of one Bing response. Keys are the `lowerCamelCase` field names. */
export interface RecordNames {
  /** The array index is the Bing number. */
  readonly enums?: Readonly<Record<string, readonly string[]>>;
  /** The object key is the Bing bit. */
  readonly flags?: Readonly<Record<string, Readonly<Record<number, string>>>>;
  /** Fields in which a negative number means that Bing has no value. */
  readonly absentWhenNegative?: readonly string[];
}

const WCF_PREFIX_RE = /^\/Date\(/;
const MAX_FLAG_BITS = 31;

function toFieldName(key: string): string {
  return key.charAt(0).toLowerCase() + key.slice(1);
}

function toFlagNames(value: number, names: Readonly<Record<number, string>>): string[] {
  return Array.from({ length: MAX_FLAG_BITS }, (_, index) => 2 ** index)
    .filter((bit) => (value & bit) !== 0)
    .map((bit) => names[bit] ?? `unknown(${bit})`);
}

function toNamedNumber(field: string, value: number, names: RecordNames): unknown {
  if (value < 0 && names.absentWhenNegative?.includes(field)) {
    return null;
  }
  const enumNames = names.enums?.[field];
  if (enumNames) {
    return enumNames[value] ?? `unknown(${value})`;
  }
  const flagNames = names.flags?.[field];
  return flagNames ? toFlagNames(value, flagNames) : value;
}

function toFieldValue(field: string, value: unknown, names: RecordNames): unknown {
  if (typeof value === "number") {
    return toNamedNumber(field, value, names);
  }
  if (typeof value === "string" && WCF_PREFIX_RE.test(value)) {
    return parseBingDate(value) ?? null;
  }
  return toPlainValue(value, names);
}

function toPlainValue(value: unknown, names: RecordNames): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => toPlainValue(item, names));
  }
  return isRecord(value) ? toPlainRecord(value, names) : value;
}

/** Converts a Bing object: `lowerCamelCase` fields, no `__type`, ISO dates, named numbers. */
export function toPlainRecord(
  record: Readonly<Record<string, unknown>>,
  names: RecordNames = {},
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(record)
      .filter(([key]) => key !== "__type")
      .map(([key, value]) => {
        const field = toFieldName(key);
        return [field, toFieldValue(field, value, names)];
      }),
  );
}
