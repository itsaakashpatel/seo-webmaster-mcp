import { BING_REQUESTS_PER_SECOND, USER_AGENT } from "../../core/constants.js";
import { getErrorCode, getErrorMessage } from "../../core/errors.js";
import { isRecord } from "../../core/guards.js";
import { ensureOk, fetchWithTimeout, readJsonSafe } from "../../core/http.js";
import { createRateLimiter } from "../../core/rate-limit.js";
import { redactSecret } from "../../core/secrets.js";
import { getSetting } from "../../config/index.js";

const BING_API_BASE = "https://ssl.bing.com/webmaster/api.svc/json";

export const BING_SETUP_GUIDE = [
  "Bing Webmaster Tools is not configured.",
  "",
  "To configure:",
  "1. Sign in to Bing Webmaster Tools (https://www.bing.com/webmasters).",
  "2. Navigate to Settings (top right gear icon) → API Access → API Key.",
  "3. Generate an API Key and copy it.",
  "4. Run `npx -y @itsaakashpatel/seo-webmaster-mcp setup` and paste the key, or set the `BING_WEBMASTER_API_KEY` environment variable in your MCP client configuration.",
  "5. Restart your MCP client. The server lists the Bing tools only when it starts with a key.",
  "6. Ensure your site is added and verified in Bing Webmaster Tools.",
].join("\n");

function readApiKey(): string | undefined {
  return getSetting("bingApiKey");
}

export function isBingConfigured(): boolean {
  return readApiKey() !== undefined;
}
export function formatBingError(error: unknown): string {
  const code = getErrorCode(error);
  const msg = getErrorMessage(error);
  // Bing reports a bad key as HTTP 400 with "InvalidApiKey", not as 401.
  if (msg.includes("InvalidApiKey")) {
    return `Bing Webmaster API rejected the API key: ${msg}\n\nCheck \`BING_WEBMASTER_API_KEY\`. Create a key in Bing Webmaster Tools Settings → API Access.`;
  }
  if (code === 401 || msg.includes("Unauthorized") || msg.includes("Invalid API Key")) {
    return `Bing Webmaster API authentication failed (401 Invalid API Key): ${msg}\n\nPlease verify your \`BING_WEBMASTER_API_KEY\` in Bing Webmaster Tools Settings → API Access.`;
  }
  if (code === 403 || msg.includes("Forbidden")) {
    return `Bing Webmaster permission denied (403): ${msg}\n\nEnsure your Bing account has verified ownership of the requested site property.`;
  }
  return msg;
}

interface BingRequest {
  readonly params?: Readonly<Record<string, string>>;
  readonly body?: Readonly<Record<string, unknown>>;
}

const acquireSlot = createRateLimiter({ limit: BING_REQUESTS_PER_SECOND, intervalMs: 1000 });

/**
 * Sends one request, with no retry, and unwraps the `{ d: ... }` envelope. The API key is removed
 * from the response body before any code reads it, so no error or result can show it.
 */
async function bingRequest(
  method: string,
  request: BingRequest,
  apiKey: string | undefined = readApiKey(),
): Promise<unknown> {
  if (!apiKey) {
    throw new Error(BING_SETUP_GUIDE);
  }
  const url = new URL(`${BING_API_BASE}/${method}`);
  url.search = new URLSearchParams({ ...request.params, apikey: apiKey }).toString();
  await acquireSlot();
  const res = await fetchWithTimeout(url, {
    method: request.body ? "POST" : "GET",
    headers: {
      Accept: "application/json",
      "User-Agent": USER_AGENT,
      ...(request.body && { "Content-Type": "application/json" }),
    },
    body: request.body && JSON.stringify(request.body),
  });
  const safe = new Response(redactSecret(await res.text(), apiKey), { status: res.status });
  const json = await readJsonSafe(await ensureOk(safe, "Bing Webmaster API"));
  return isRecord(json) && "d" in json ? json.d : json;
}

/** Lists the sites of a key that is not saved yet. Setup uses this to test a key. */
export async function countBingSitesForKey(apiKey: string): Promise<number> {
  const sites = await withBingErrors(() => bingRequest("GetUserSites", {}, apiKey));
  return Array.isArray(sites) ? sites.length : 0;
}

/** Calls a Bing method that reads with `GET`. */
export function bingGet(
  method: string,
  params: Readonly<Record<string, string>> = {},
): Promise<unknown> {
  return bingRequest(method, { params });
}

/** Calls a Bing method that takes a JSON body. */
export function bingPost(
  method: string,
  body: Readonly<Record<string, unknown>>,
): Promise<unknown> {
  return bingRequest(method, { body });
}

/** Runs a Bing call and rethrows any failure with a formatted message. */
export async function withBingErrors<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (err: unknown) {
    throw new Error(formatBingError(err), { cause: err });
  }
}
