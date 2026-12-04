import type { ApprovalGroup } from "./groups.js";

const approved = new Set<string>();
let noticeShown = false;

function keyOf(group: ApprovalGroup, site: string): string {
  return `${group}\u0000${site}`;
}

/** A session approval is for one group and one site, until the server stops. */
export function isSessionApproved(group: ApprovalGroup, site: string | undefined): boolean {
  return site !== undefined && approved.has(keyOf(group, site));
}

export function addSessionApproval(group: ApprovalGroup, site: string): void {
  approved.add(keyOf(group, site));
}

/** True once. The notice for a client without dialogs shows on the first risky result only. */
export function takeNoDialogNotice(): boolean {
  const first = !noticeShown;
  noticeShown = true;
  return first;
}

/** Clears all state. Tests use this. */
export function resetSessionState(): void {
  approved.clear();
  noticeShown = false;
}
