// Exercise 15: choose the compute unit limit of a transaction from its simulation.

/** Most compute units one transaction may ask for. */
export const MAX_COMPUTE_UNITS = 1_400_000;
/** Margin proportional to the estimate, in percent. */
export const MARGIN_PERCENT = 15;
/** Fixed reserve for work the simulation may not have seen. */
export const ACCRUAL_RESERVE = 40_000;

/**
 * Returns the compute unit limit to set, given the units consumed by a simulation:
 * the estimate plus its margin, rounded up to a whole unit, plus the fixed reserve,
 * and never more than `MAX_COMPUTE_UNITS`.
 *
 * Throws a RangeError when `estimate` is not a positive integer.
 */
export function chooseComputeUnitLimit(estimate: number): number {
  throw new Error("write your answer here");
}
