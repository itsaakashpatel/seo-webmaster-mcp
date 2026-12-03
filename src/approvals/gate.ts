import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ElicitRequestFormParams } from "@modelcontextprotocol/sdk/types.js";
import { getApprovalChoice } from "../config/index.js";
import { ApprovalError } from "../core/errors.js";
import type { ToolResult } from "../core/responses.js";
import { renderDialogMessage, type DialogContent } from "./format.js";
import { addSessionApproval, isSessionApproved, takeNoDialogNotice } from "./session.js";

export const DIALOG_TIMEOUT_MS = 10 * 60 * 1000;

export const NO_DIALOG_NOTICE =
  "This client cannot show approval dialogs. The server did not ask you before this change.";

export interface ApprovalRequest extends DialogContent {
  /** The site of the call, in the form of a session key. Empty when there is no single site. */
  readonly sessionKey: string | undefined;
  readonly signal?: AbortSignal;
}

export interface ApprovalOutcome {
  /** Text for the start of the result. */
  readonly notice?: string;
}

/** True when the client sent the `elicitation` capability with form mode. */
export function clientSupportsDialogs(server: McpServer): boolean {
  const elicitation = server.server.getClientCapabilities()?.elicitation;
  // An empty `elicitation` object means form mode in the first version of the protocol.
  return (
    elicitation !== undefined && (elicitation.form !== undefined || elicitation.url === undefined)
  );
}

function offersSession(request: ApprovalRequest): boolean {
  return request.group !== "access" && request.sessionKey !== undefined;
}

const SCOPE_FIELD = {
  type: "string",
  title: "Scope",
  description: "once: this call only. session: this group on this site until the server stops.",
  enum: ["once", "session"],
  default: "once",
} as const;

function buildForm(request: ApprovalRequest): ElicitRequestFormParams {
  return {
    mode: "form",
    message: renderDialogMessage(request),
    requestedSchema: {
      type: "object",
      properties: offersSession(request)
        ? { scope: { ...SCOPE_FIELD, enum: [...SCOPE_FIELD.enum] } }
        : {},
    },
  };
}

function notApproved(tool: string): ApprovalError {
  return new ApprovalError(`The user did not approve ${tool}.`);
}

async function askUser(server: McpServer, request: ApprovalRequest) {
  try {
    return await server.server.elicitInput(buildForm(request), {
      timeout: DIALOG_TIMEOUT_MS,
      signal: request.signal,
    });
  } catch {
    // A timeout, a client cancel or a protocol error. All of them mean no approval.
    throw notApproved(request.tool);
  }
}

async function runDialog(server: McpServer, request: ApprovalRequest): Promise<void> {
  const result = await askUser(server, request);
  if (result.action === "decline") {
    throw new ApprovalError(
      `The user rejected ${request.tool}. Do not call it again unless the user asks.`,
    );
  }
  // The client can cancel the call just after the user accepts.
  if (result.action !== "accept" || request.signal?.aborted) {
    throw notApproved(request.tool);
  }
  if (result.content?.scope === "session" && offersSession(request) && request.sessionKey) {
    addSessionApproval(request.group, request.sessionKey);
  }
}

function needsNoDialog(request: ApprovalRequest): boolean {
  const { group } = request;
  return (
    group === "read" ||
    getApprovalChoice(group) === "run" ||
    isSessionApproved(group, request.sessionKey)
  );
}

/**
 * Decides before the server sends any request. It returns when the call may run. It throws an
 * `ApprovalError` when the user declines, cancels, or does not answer in 10 minutes.
 */
export async function requireApproval(
  server: McpServer,
  request: ApprovalRequest,
): Promise<ApprovalOutcome> {
  const outcome = await decide(server, request);
  // The last check before the request: the client can cancel the call at any time.
  if (request.signal?.aborted) {
    throw notApproved(request.tool);
  }
  return outcome;
}

async function decide(server: McpServer, request: ApprovalRequest): Promise<ApprovalOutcome> {
  if (needsNoDialog(request)) {
    return {};
  }
  if (!clientSupportsDialogs(server)) {
    // The client prompt for the tool is the only approval. The agent and the user get a warning.
    return takeNoDialogNotice() ? { notice: NO_DIALOG_NOTICE } : {};
  }
  await runDialog(server, request);
  return {};
}

/** Adds the notice to the first text block of a result. */
export function prependNotice(result: ToolResult, outcome: ApprovalOutcome): ToolResult {
  const [first, ...rest] = result.content;
  if (!outcome.notice || !first) {
    return result;
  }
  return {
    ...result,
    content: [{ ...first, text: `${outcome.notice}\n\n${first.text}` }, ...rest],
  };
}
