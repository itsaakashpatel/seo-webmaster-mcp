import { setTimeout as delay } from "node:timers/promises";

export interface RateLimiterOptions {
  readonly limit: number;
  readonly intervalMs: number;
  readonly now?: () => number;
  readonly sleep?: (ms: number) => Promise<unknown>;
}

/** Returns a function that resolves when the next request can start (sliding window). */
export function createRateLimiter(options: RateLimiterOptions): () => Promise<void> {
  const { limit, intervalMs, now = Date.now, sleep = delay } = options;
  let starts: number[] = [];
  let queue: Promise<void> = Promise.resolve();

  async function reserve(): Promise<void> {
    starts = starts.filter((start) => now() - start < intervalMs);
    const oldest = starts.at(-limit);
    if (oldest !== undefined) {
      await sleep(oldest + intervalMs - now());
    }
    starts.push(now());
  }

  return () => {
    queue = queue.then(reserve);
    return queue;
  };
}
