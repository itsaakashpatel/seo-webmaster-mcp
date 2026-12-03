import { google } from "googleapis";
import { getErrorCode } from "../../core/errors.js";
import { withGoogleErrors } from "./auth.js";

const SEARCH_CONSOLE_SCOPES = ["https://www.googleapis.com/auth/webmasters.readonly"];
const INDEXING_SCOPES = ["https://www.googleapis.com/auth/indexing"];

export type IndexingAccess = "ok" | "forbidden";

/** `undefined` for the key file means Application Default Credentials. */
function authFor(keyFile: string | undefined, scopes: string[]) {
  return new google.auth.GoogleAuth({ keyFile, scopes });
}

/** Lists the Search Console sites of a credential that is not saved yet. Read only. */
export function countSearchConsoleSites(keyFile: string | undefined): Promise<number> {
  return withGoogleErrors(async () => {
    const client = google.searchconsole({
      version: "v1",
      auth: authFor(keyFile, SEARCH_CONSOLE_SCOPES),
    });
    const res = await client.sites.list();
    return res.data.siteEntry?.length ?? 0;
  });
}

/**
 * Reads the notification state of one URL. This is a read call. An HTTP 404 means that the
 * access works and that no notification exists. A 403 means that the API is off or that the
 * account is not an owner.
 */
export async function testIndexingAccess(
  keyFile: string | undefined,
  url: string,
): Promise<IndexingAccess> {
  const client = google.indexing({ version: "v3", auth: authFor(keyFile, INDEXING_SCOPES) });
  try {
    await client.urlNotifications.getMetadata({ url });
    return "ok";
  } catch (err: unknown) {
    const code = getErrorCode(err);
    if (code === 404) {
      return "ok";
    }
    if (code === 403) {
      return "forbidden";
    }
    return withGoogleErrors(() => Promise.reject(err), "indexing");
  }
}
