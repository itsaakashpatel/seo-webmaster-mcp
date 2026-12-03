/** The subset of an MCP `CallToolResult` that the tools return. */
export interface ToolResult {
  [key: string]: unknown;
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

export function okText(text: string): ToolResult {
  return { content: [{ type: "text", text }] };
}

export function okStructured(text: string, data: Record<string, unknown>): ToolResult {
  return { ...okText(text), structuredContent: data };
}

export function errText(text: string): ToolResult {
  return { isError: true, content: [{ type: "text", text }] };
}
