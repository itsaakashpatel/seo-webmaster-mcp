import { asRecordArray, asString } from "../../core/guards.js";
import { bingGet, bingPost, withBingErrors } from "./auth.js";
import { wireNumber } from "./wire.js";

/** Sends one write request. Bing returns no data. It is never retried. */
export function sendBingWrite(
  method: string,
  body: Readonly<Record<string, unknown>>,
): Promise<void> {
  return withBingErrors(async () => {
    await bingPost(method, body);
  });
}

export interface SiteRoleSelector {
  readonly userEmail: string;
  readonly delegatedUrl?: string;
  readonly role?: string;
}

function matches(record: Record<string, unknown>, selector: SiteRoleSelector): boolean {
  const { userEmail, delegatedUrl, role } = selector;
  return (
    asString(record.Email, "").toLowerCase() === userEmail.toLowerCase() &&
    (delegatedUrl === undefined || record.Site === delegatedUrl) &&
    (role === undefined || record.Role === wireNumber("role", role))
  );
}

/** Bing removes a role only when it receives the whole role object that it returned. */
export function findSiteRole(
  siteUrl: string,
  selector: SiteRoleSelector,
): Promise<Record<string, unknown>> {
  return withBingErrors(async () => {
    const roles = asRecordArray(
      await bingGet("GetSiteRoles", { siteUrl, includeAllSubdomains: "true" }),
    );
    const found = roles.filter((record) => matches(record, selector));
    const [only] = found;
    if (!only) {
      throw new Error(`No role matches ${selector.userEmail} on ${siteUrl}.`);
    }
    if (found.length > 1) {
      const list = found.map((r) => `${asString(r.Site, "?")} (role ${String(r.Role)})`);
      throw new Error(`More than one role matches. Add delegatedUrl or role: ${list.join(", ")}.`);
    }
    return only;
  });
}
