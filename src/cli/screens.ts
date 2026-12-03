/** Pure state logic for the menu and checkbox screens. No terminal code is in this file. */

export type KeyName = "up" | "down" | "space" | "enter" | "other";

export interface MenuOption<T extends string> {
  readonly value: T;
  readonly label: string;
}

export interface CheckboxItem {
  readonly id: string;
  readonly label: string;
  readonly note: string;
  readonly checked: boolean;
  /** A locked item shows its state and cannot change. */
  readonly locked?: boolean;
}

export interface CheckboxState {
  readonly items: readonly CheckboxItem[];
  readonly cursor: number;
}

export type CheckboxOutcome = "submit" | "cancel";

/** Moves the cursor one row and wraps at both ends. */
export function moveCursor(cursor: number, rows: number, key: KeyName): number {
  if (key === "up") {
    return (cursor - 1 + rows) % rows;
  }
  return key === "down" ? (cursor + 1) % rows : cursor;
}

/** The result of one key in a menu: the new cursor, and the chosen row after Enter. */
export function stepMenu(
  cursor: number,
  rows: number,
  key: KeyName,
): { cursor: number; chosen?: number } {
  return key === "enter" ? { cursor, chosen: cursor } : { cursor: moveCursor(cursor, rows, key) };
}

export function renderMenu(title: string, labels: readonly string[], cursor: number): string[] {
  return [title, ...labels.map((label, index) => `${index === cursor ? ">" : " "} ${label}`)];
}

function toggleAt(state: CheckboxState): CheckboxState {
  const item = state.items[state.cursor];
  if (!item || item.locked) {
    return state;
  }
  const items = state.items.map((entry, index) =>
    index === state.cursor ? { ...entry, checked: !entry.checked } : entry,
  );
  return { ...state, items };
}

/** Rows: the items, then Submit, then Cancel. Space toggles an item. Enter acts on the row. */
export function stepCheckbox(
  state: CheckboxState,
  key: KeyName,
): { state: CheckboxState; outcome?: CheckboxOutcome } {
  const rows = state.items.length + 2;
  if (key === "up" || key === "down") {
    return { state: { ...state, cursor: moveCursor(state.cursor, rows, key) } };
  }
  const onSubmit = state.cursor === state.items.length;
  const onCancel = state.cursor === state.items.length + 1;
  if (key === "enter" && (onSubmit || onCancel)) {
    return { state, outcome: onSubmit ? "submit" : "cancel" };
  }
  return key === "space" || key === "enter" ? { state: toggleAt(state) } : { state };
}

export function renderCheckbox(title: string, state: CheckboxState): string[] {
  const mark = (index: number): string => (index === state.cursor ? ">" : " ");
  const items = state.items.map((item, index) =>
    `${mark(index)} [${item.checked ? "x" : " "}] ${item.label}  ${item.note}`.trimEnd(),
  );
  const count = state.items.length;
  return [
    title,
    ...items,
    `${mark(count)} Submit`,
    `${mark(count + 1)} Cancel`,
    "(Up and Down move. Space selects. Enter confirms.)",
  ];
}

export interface KeyPress {
  readonly name?: string;
  readonly ctrl?: boolean;
}

/** Maps a keypress event of Node to a key name. Ctrl+C is not handled here. */
export function toKeyName(key: KeyPress): KeyName {
  const names: Readonly<Record<string, KeyName>> = {
    up: "up",
    k: "up",
    down: "down",
    j: "down",
    space: "space",
    return: "enter",
    enter: "enter",
  };
  return (key.name !== undefined ? names[key.name] : undefined) ?? "other";
}

/** Applies one chunk of typed input to a hidden prompt. */
export function applyHiddenInput(
  buffer: string,
  chunk: string,
): { buffer: string; done: boolean; cancelled: boolean } {
  // An arrow key or another key sequence arrives as one chunk that starts with Escape.
  if (chunk.startsWith("\u001b")) {
    return { buffer, done: false, cancelled: false };
  }
  let next = buffer;
  for (const char of chunk) {
    if (char === "\u0003") {
      return { buffer: "", done: false, cancelled: true };
    }
    if (char === "\r" || char === "\n") {
      return { buffer: next, done: true, cancelled: false };
    }
    next = char === "\u007f" || char === "\b" ? next.slice(0, -1) : appendPrintable(next, char);
  }
  return { buffer: next, done: false, cancelled: false };
}

function appendPrintable(buffer: string, char: string): string {
  // Control characters are not part of a key.
  return (char.codePointAt(0) ?? 0) < 0x20 ? buffer : `${buffer}${char}`;
}
