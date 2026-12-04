// Keeping the demo prices fresh for as long as the operator wants them to be.
import { explainError } from "../../src/chain/errors.ts";

// Pools accept a price for 300 seconds at most: a longer pause would leave them stale
// between two refreshes. A shorter one only costs fees.
const MIN_SECONDS = 30;
const MAX_SECONDS = 240;

export function parseInterval(value: string): number {
  const seconds = Number(value);
  if (!/^\d+$/.test(value) || seconds < MIN_SECONDS || seconds > MAX_SECONDS) {
    throw new Error(`--every takes from ${MIN_SECONDS} to ${MAX_SECONDS} seconds.`);
  }
  return seconds;
}

/** Waits and refreshes until the process is stopped. A refresh that fails is tried again. */
export async function republish(input: {
  wait: () => Promise<unknown>;
  refresh: () => Promise<unknown>;
  report: (line: string) => void;
}): Promise<never> {
  for (;;) {
    await input.wait();
    try {
      await input.refresh();
    } catch (error) {
      input.report(`Price refresh failed: ${explainError(error)}`);
    }
  }
}
