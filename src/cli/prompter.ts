import type { CheckboxItem, CheckboxOutcome, MenuOption } from "./screens.js";

/** The user pressed Ctrl+C, or chose Cancel. */
export class SetupCancelled extends Error {
  constructor(options?: ErrorOptions) {
    super("Setup cancelled.", options);
    this.name = "SetupCancelled";
  }
}

export interface CheckboxResult {
  readonly outcome: CheckboxOutcome;
  readonly checked: Readonly<Record<string, boolean>>;
}

/** All terminal input and output of the setup. Tests replace it with a scripted version. */
export interface Prompter {
  say(text: string): void;
  line(question: string): Promise<string>;
  /** Reads text without echo. Use it for every key. */
  secret(question: string): Promise<string>;
  choose<T extends string>(title: string, options: readonly MenuOption<T>[]): Promise<T>;
  confirm(question: string, defaultYes?: boolean): Promise<boolean>;
  checkbox(title: string, items: readonly CheckboxItem[]): Promise<CheckboxResult>;
}

/** Reads a yes or no. An empty answer gives the default. */
export function parseYesNo(answer: string, defaultYes: boolean): boolean {
  const text = answer.trim().toLowerCase();
  if (text === "") {
    return defaultYes;
  }
  return text === "y" || text === "yes";
}
