// Mirror of `crates/solend-math/src/fixed.rs`. Integers only: a float would drift
// from what the program computes.

export const WAD = 10n ** 18n;
export const BPS = 10_000n;
export const SECONDS_PER_YEAR = 31_536_000n;
export const U64_MAX = 2n ** 64n - 1n;
export const U128_MAX = 2n ** 128n - 1n;

export type Rounding = "down" | "up";

/** `a * b / divisor` with a wide intermediate, refusing what a `u128` cannot hold. */
export function mulDiv(a: bigint, b: bigint, divisor: bigint, rounding: Rounding): bigint {
  if (divisor === 0n) throw new RangeError("Division by zero");
  const product = a * b;
  let quotient = product / divisor;
  if (rounding === "up" && product % divisor !== 0n) quotient += 1n;
  if (quotient > U128_MAX) throw new RangeError("Result does not fit in 128 bits");
  return quotient;
}

export function bpsToWad(bps: number): bigint {
  return (BigInt(bps) * WAD) / BPS;
}

export function min(a: bigint, b: bigint): bigint {
  return a < b ? a : b;
}

export function saturatingSub(a: bigint, b: bigint): bigint {
  return a > b ? a - b : 0n;
}
