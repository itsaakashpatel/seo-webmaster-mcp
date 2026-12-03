import { emitKeypressEvents } from "node:readline";
import { createInterface } from "node:readline/promises";
import { parseYesNo, SetupCancelled, type CheckboxResult, type Prompter } from "./prompter.js";
import {
  applyHiddenInput,
  renderCheckbox,
  renderMenu,
  stepCheckbox,
  stepMenu,
  toKeyName,
  type CheckboxState,
  type KeyName,
  type MenuOption,
  type CheckboxItem,
} from "./screens.js";

type Input = NodeJS.ReadStream;
type Output = NodeJS.WriteStream;

interface Screen<S, R> {
  readonly initial: S;
  readonly step: (state: S, key: KeyName) => { state: S; result?: R };
  readonly render: (state: S) => string[];
}

function enterRawMode(input: Input): () => void {
  emitKeypressEvents(input);
  input.setRawMode(true);
  input.resume();
  return () => {
    input.setRawMode(false);
    input.pause();
  };
}

/** Draws a screen again in place: it moves up over the old lines and clears them. */
function draw(output: Output, lines: readonly string[], previous: number): void {
  output.write(previous > 0 ? `\u001b[${previous}A\u001b[0J` : "");
  output.write(`${lines.join("\n")}\n`);
}

function runScreen<S, R>(input: Input, output: Output, screen: Screen<S, R>): Promise<R> {
  return new Promise((resolve, reject) => {
    const leave = enterRawMode(input);
    let state = screen.initial;
    let height = 0;
    const show = (): void => {
      const lines = screen.render(state);
      draw(output, lines, height);
      height = lines.length;
    };
    const onKey = (_text: string, key: { name?: string; ctrl?: boolean }): void => {
      if (key.ctrl && key.name === "c") {
        finish(() => reject(new SetupCancelled()));
        return;
      }
      const next = screen.step(state, toKeyName(key));
      state = next.state;
      if (next.result === undefined) {
        show();
        return;
      }
      const { result } = next;
      finish(() => resolve(result));
    };
    const finish = (settle: () => void): void => {
      input.off("keypress", onKey);
      leave();
      settle();
    };
    input.on("keypress", onKey);
    show();
  });
}

async function readLine(input: Input, output: Output, question: string): Promise<string> {
  const rl = createInterface({ input, output });
  const abort = new AbortController();
  rl.once("SIGINT", () => abort.abort());
  try {
    return await rl.question(question, { signal: abort.signal });
  } catch (err: unknown) {
    // Ctrl+C aborts the question. Other read errors also end the setup.
    throw new SetupCancelled({ cause: err });
  } finally {
    rl.close();
  }
}

function readSecret(input: Input, output: Output, question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    output.write(question);
    const leave = enterRawMode(input);
    let buffer = "";
    const onData = (chunk: Buffer): void => {
      const next = applyHiddenInput(buffer, chunk.toString("utf8"));
      buffer = next.buffer;
      if (!next.done && !next.cancelled) {
        return;
      }
      input.off("data", onData);
      leave();
      output.write("\n");
      if (next.cancelled) {
        reject(new SetupCancelled());
      } else {
        resolve(buffer.trim());
      }
    };
    input.on("data", onData);
  });
}

/** The real prompter. It needs a terminal on stdin and stdout. */
export function createTerminalPrompter(
  input: Input = process.stdin,
  output: Output = process.stdout,
): Prompter {
  return {
    say: (text) => {
      output.write(`${text}\n`);
    },
    line: (question) => readLine(input, output, question),
    secret: (question) => readSecret(input, output, question),
    confirm: async (question, defaultYes = false) =>
      parseYesNo(
        await readLine(input, output, `${question} ${defaultYes ? "(Y/n)" : "(y/N)"} `),
        defaultYes,
      ),
    async choose<T extends string>(title: string, options: readonly MenuOption<T>[]): Promise<T> {
      const labels = options.map((option) => option.label);
      const chosen = await runScreen(input, output, {
        initial: 0,
        step: (cursor: number, key: KeyName) => {
          const next = stepMenu(cursor, labels.length, key);
          return { state: next.cursor, result: next.chosen };
        },
        render: (cursor: number) => renderMenu(title, labels, cursor),
      });
      const option = options[chosen];
      if (!option) {
        throw new Error("The menu returned a row that does not exist.");
      }
      return option.value;
    },
    async checkbox(title: string, items: readonly CheckboxItem[]): Promise<CheckboxResult> {
      const final = await runScreen<
        CheckboxState,
        { state: CheckboxState; outcome: "submit" | "cancel" }
      >(input, output, {
        initial: { items, cursor: 0 },
        step: (state, key) => {
          const next = stepCheckbox(state, key);
          return {
            state: next.state,
            result: next.outcome ? { state: next.state, outcome: next.outcome } : undefined,
          };
        },
        render: (state) => renderCheckbox(title, state),
      });
      return {
        outcome: final.outcome,
        checked: Object.fromEntries(final.state.items.map((item) => [item.id, item.checked])),
      };
    },
  };
}
