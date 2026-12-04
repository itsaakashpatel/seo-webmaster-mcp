import test from "node:test";
import assert from "node:assert/strict";
import {
  applyHiddenInput,
  moveCursor,
  renderCheckbox,
  stepCheckbox,
  stepMenu,
  toKeyName,
  type CheckboxItem,
  type CheckboxState,
} from "../build/cli/screens.js";

const ITEMS: CheckboxItem[] = [
  { id: "read", label: "Read", note: "always on", checked: true, locked: true },
  { id: "submit", label: "Submit", note: "quota", checked: false },
  { id: "access", label: "Access", note: "risk", checked: false },
];

function press(state: CheckboxState, ...keys: Array<Parameters<typeof stepCheckbox>[1]>) {
  return keys.reduce<{ state: CheckboxState; outcome?: "submit" | "cancel" }>(
    (current, key) => (current.outcome ? current : stepCheckbox(current.state, key)),
    { state },
  );
}

test("the cursor wraps at both ends", () => {
  assert.equal(moveCursor(0, 3, "up"), 2);
  assert.equal(moveCursor(2, 3, "down"), 0);
  assert.equal(moveCursor(1, 3, "other"), 1);
});

test("a menu returns the row after Enter", () => {
  assert.deepEqual(stepMenu(1, 4, "down"), { cursor: 2 });
  assert.deepEqual(stepMenu(2, 4, "enter"), { cursor: 2, chosen: 2 });
});

test("Space toggles an item, and a locked item does not change", () => {
  const start: CheckboxState = { items: ITEMS, cursor: 0 };
  assert.equal(press(start, "space").state.items[0]?.checked, true);
  const toggled = press(start, "down", "space").state;
  assert.equal(toggled.items[1]?.checked, true);
  assert.equal(press(toggled, "space").state.items[1]?.checked, false);
});

test("Enter on Submit and on Cancel ends the screen", () => {
  const start: CheckboxState = { items: ITEMS, cursor: 0 };
  const submit = press(start, "down", "down", "down", "enter");
  assert.equal(submit.outcome, "submit");
  const cancel = press(start, "up", "enter");
  assert.equal(cancel.outcome, "cancel");
  // Enter on an item toggles it and does not end the screen.
  const item = press(start, "down", "enter");
  assert.equal(item.outcome, undefined);
  assert.equal(item.state.items[1]?.checked, true);
});

test("the checkbox screen shows marks, the cursor, Submit and Cancel", () => {
  const lines = renderCheckbox("Run without asking:", { items: ITEMS, cursor: 1 });
  assert.equal(lines[0], "Run without asking:");
  assert.match(lines[1] ?? "", /^ {2}\[x\] Read/);
  assert.match(lines[2] ?? "", /^> \[ \] Submit/);
  assert.ok(lines.includes("  Submit") && lines.includes("  Cancel"));
});

test("keys map to names", () => {
  assert.equal(toKeyName({ name: "up" }), "up");
  assert.equal(toKeyName({ name: "return" }), "enter");
  assert.equal(toKeyName({ name: "space" }), "space");
  assert.equal(toKeyName({ name: "x" }), "other");
  assert.equal(toKeyName({}), "other");
});

test("hidden input collects text, handles Backspace, Enter and Ctrl+C", () => {
  assert.deepEqual(applyHiddenInput("", "abc"), { buffer: "abc", done: false, cancelled: false });
  assert.equal(applyHiddenInput("abc", "\u007fd").buffer, "abd");
  assert.deepEqual(applyHiddenInput("ab", "c\r"), { buffer: "abc", done: true, cancelled: false });
  assert.equal(applyHiddenInput("ab", "\u0003").cancelled, true);
  // An arrow key sequence adds nothing.
  assert.equal(applyHiddenInput("ab", "\u001b[A").buffer, "ab");
});
