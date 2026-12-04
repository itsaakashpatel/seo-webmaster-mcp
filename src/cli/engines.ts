import { isBingConfigured } from "../providers/bing/auth.js";
import { isGoogleConfigured } from "../providers/google/auth.js";
import { isIndexNowConfigured } from "../providers/indexnow/provider.js";

export function isAnyEngineConfigured(): boolean {
  return isGoogleConfigured() || isBingConfigured() || isIndexNowConfigured();
}
