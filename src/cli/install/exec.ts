import { execFile } from "node:child_process";
import type { RunResult } from "./clients.js";

/** Runs a command without a shell. A command that does not start gives an error. */
export function runCommand(file: string, args: readonly string[]): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    execFile(file, [...args], { timeout: 30_000 }, (error, stdout, stderr) => {
      if (error && !("code" in error && typeof error.code === "number")) {
        reject(error);
        return;
      }
      const code = error && typeof error.code === "number" ? error.code : 0;
      resolve({ code, output: `${stdout}${stderr}`.trim() });
    });
  });
}
