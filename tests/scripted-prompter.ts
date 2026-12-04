import assert from "node:assert/strict";
import { SetupCancelled, type CheckboxResult, type Prompter } from "../build/cli/prompter.js";
import type { CheckboxItem, MenuOption } from "../build/cli/screens.js";

export type Answer =
  | ["choose", string]
  | ["line", string]
  | ["secret", string]
  | ["confirm", boolean]
  | ["checkbox", "cancel" | Record<string, boolean>]
  | ["cancel-key"];

/** A prompter that reads scripted answers and records all output, including the questions. */
export class ScriptedPrompter implements Prompter {
  readonly output: string[] = [];
  readonly secrets: string[] = [];
  private readonly answers: Answer[];
  constructor(answers: Answer[]) {
    this.answers = answers;
  }

  private take(kind: string): Answer {
    const answer = this.answers.shift();
    assert.ok(answer, `no answer is left for ${kind}`);
    if (answer[0] === "cancel-key") {
      throw new SetupCancelled();
    }
    assert.equal(answer[0], kind, `expected ${kind}, got ${answer[0]}`);
    return answer;
  }

  say(text: string): void {
    this.output.push(text);
  }
  async line(question: string): Promise<string> {
    this.output.push(question);
    return String(this.take("line")[1]);
  }
  async secret(question: string): Promise<string> {
    this.output.push(question);
    const value = String(this.take("secret")[1]);
    this.secrets.push(value);
    return value;
  }
  async choose<T extends string>(title: string, options: readonly MenuOption<T>[]): Promise<T> {
    this.output.push(title, ...options.map((option) => option.label));
    const value = String(this.take("choose")[1]);
    assert.ok(
      options.some((option) => option.value === value),
      `${value} is not an option of ${title}`,
    );
    return value as T;
  }
  async confirm(question: string): Promise<boolean> {
    this.output.push(question);
    return Boolean(this.take("confirm")[1]);
  }
  async checkbox(title: string, items: readonly CheckboxItem[]): Promise<CheckboxResult> {
    this.output.push(title, ...items.map((item) => `${item.label} ${item.note}`));
    const value = this.take("checkbox")[1];
    const current = Object.fromEntries(items.map((item) => [item.id, item.checked]));
    return value === "cancel"
      ? { outcome: "cancel", checked: current }
      : { outcome: "submit", checked: { ...current, ...(value as Record<string, boolean>) } };
  }
  get text(): string {
    return this.output.join("\n");
  }
}
