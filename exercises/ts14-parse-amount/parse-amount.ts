// Exercise 14: turn a typed amount into base units, without any floating point.

export const U64_MAX = 2n ** 64n - 1n;

export type Refusal = "empty" | "format" | "too-precise" | "zero" | "too-large";

export type ParsedAmount = { ok: true; amount: bigint } | { ok: false; reason: Refusal };

/**
 * Reads `text`, typed by a user, as an amount of a token with `decimals` decimals
 * (an integer from 0 to 12), and returns it in base units.
 *
 * Never throws for a bad text: it returns the first reason that applies, in the
 * order of the `Refusal` type.
 */
export function toBaseUnits(text: string, decimals: number): ParsedAmount {
  throw new Error("write your answer here");
}
