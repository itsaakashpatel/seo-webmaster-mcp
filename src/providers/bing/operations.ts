import { asRecordArray, isRecord } from "../../core/guards.js";
import { bingGet, bingPost, withBingErrors } from "./auth.js";
import { toPlainRecord, type RecordNames } from "./records.js";

/** The names of the Bing numbers, for all operations. A string value is never renamed. */
const NAMES: RecordNames = {
  enums: {
    role: ["administrator", "readOnly", "readWrite"],
    blockReason: ["unknown(0)", "adultContent", "copyright", "illegalContent", "other"],
    entityType: ["page", "directory"],
    requestType: ["cacheOnly", "fullRemoval"],
    type: ["page", "directory", "domain", "subdomain"],
    weight: ["disabled", "low", "normal", "high"],
  },
  flags: {
    issues: {
      1: "code301",
      2: "code302",
      4: "code4xx",
      8: "code5xx",
      16: "blockedByRobotsTxt",
      32: "containsMalware",
      64: "importantUrlBlockedByRobotsTxt",
      128: "dnsErrors",
      256: "timeOutErrors",
    },
  },
  // Bing sends -1 when it has no position.
  absentWhenNegative: ["avgClickPosition", "avgImpressionPosition"],
};

export interface BingOperation {
  readonly method: string;
  readonly params?: Readonly<Record<string, string>>;
  /** Set for the methods that take a JSON body. */
  readonly body?: Readonly<Record<string, unknown>>;
}

/** Calls one Bing method. Returns a list of plain records, one plain record, or `null`. */
export function readBingOperation(operation: BingOperation): Promise<unknown> {
  return withBingErrors(async () => {
    const { method, params, body } = operation;
    const data = body ? await bingPost(method, body) : await bingGet(method, params);
    if (Array.isArray(data)) {
      return asRecordArray(data).map((record) => toPlainRecord(record, NAMES));
    }
    return isRecord(data) ? toPlainRecord(data, NAMES) : null;
  });
}
