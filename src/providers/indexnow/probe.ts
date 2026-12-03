import { fetchWithTimeout, readBodyText } from "../../core/http.js";
import { parseHttpUrl } from "../../core/urls.js";
import { USER_AGENT } from "../../core/constants.js";

export type KeyFileState = "match" | "missing" | "mismatch";

export interface KeyFileCheck {
  readonly siteUrl: string;
  readonly key: string;
  readonly keyLocation?: string;
}

/** Reads the key file from the site and compares its content with the key. */
export async function checkIndexNowKeyFile(check: KeyFileCheck): Promise<KeyFileState> {
  const site = parseHttpUrl(check.siteUrl);
  if (!site) {
    throw new Error("Use a full http(s) site URL, for example https://example.com/.");
  }
  const url =
    (check.keyLocation ? parseHttpUrl(check.keyLocation) : undefined) ??
    new URL(`/${check.key}.txt`, site.origin);
  const res = await fetchWithTimeout(url, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) {
    return "missing";
  }
  return (await readBodyText(res)).trim() === check.key ? "match" : "mismatch";
}
