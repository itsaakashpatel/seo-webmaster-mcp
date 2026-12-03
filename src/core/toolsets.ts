export const TOOL_AREAS = [
  "sites",
  "submission",
  "traffic",
  "crawl",
  "keywords",
  "links",
  "url_info",
  "blocking",
  "regional",
  "parameters",
  "deprecated",
] as const;
export type ToolArea = (typeof TOOL_AREAS)[number];

export const WRITE_LEVELS = ["off", "add", "all"] as const;
export type WriteLevel = (typeof WRITE_LEVELS)[number];

/** `add` cannot remove content from results. `change` can, or changes access or configuration. */
export type ToolClass = "read" | "add" | "change";

export interface ToolConfig {
  readonly areas: ReadonlySet<ToolArea>;
  readonly writes: WriteLevel;
}

export interface RawToolConfig {
  readonly toolsets?: string;
  readonly writes?: string;
}

const DEFAULT_AREAS: readonly ToolArea[] = ["traffic", "crawl", "links", "url_info"];

const ALLOWED_CLASSES: Readonly<Record<WriteLevel, readonly ToolClass[]>> = {
  off: ["read"],
  add: ["read", "add"],
  all: ["read", "add", "change"],
};

function matchValue<T extends string>(value: string, allowed: readonly T[], variable: string): T {
  const match = allowed.find((candidate) => candidate === value);
  if (!match) {
    throw new Error(`Invalid ${variable} value "${value}". Use one of: ${allowed.join(", ")}.`);
  }
  return match;
}

function parseAreas(raw: string): readonly ToolArea[] {
  const names = raw
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name.length > 0);
  if (names.length === 0) {
    return DEFAULT_AREAS;
  }
  if (names.includes("all")) {
    return TOOL_AREAS;
  }
  return names.map((name) => matchValue(name, TOOL_AREAS, "BING_WEBMASTER_TOOLSETS"));
}

/** Parses the two tool variables. An empty value means the default. */
export function parseToolConfig(raw: RawToolConfig): ToolConfig {
  const writes = raw.writes?.trim().toLowerCase() || "off";
  return {
    areas: new Set(parseAreas(raw.toolsets?.toLowerCase() ?? "")),
    writes: matchValue(writes, WRITE_LEVELS, "BING_WEBMASTER_WRITES"),
  };
}

export function isToolEnabled(config: ToolConfig, area: ToolArea, toolClass: ToolClass): boolean {
  return config.areas.has(area) && ALLOWED_CLASSES[config.writes].includes(toolClass);
}
