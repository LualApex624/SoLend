// Exercise 18: find the largest offer a liquidation accepts, by bisection.

/** The largest amount an instruction can carry: "repay as much as allowed". */
export const U64_MAX = 2n ** 64n - 1n;
/** Basis points in a whole. */
export const BPS = 10_000n;
/** Taken off the exact ceiling, in basis points of that ceiling. */
export const OFFER_MARGIN_BPS = 50n;

/** What the program would answer to an offer. */
export type Quote =
  | { status: "ready"; repay: bigint }
  | { status: "healthy" | "nothing" | "dust" | "crumb" };

export interface Offer {
  /** What to send as the most the liquidator is willing to repay. */
  maxRepay: bigint;
  /** The answer for exactly that amount. */
  quote: Quote;
}

/**
 * Returns the offer to make on a position that owes `debt`, so that the repayment is as
 * large as possible without leaving a crumb of collateral.
 *
 * `quote` answers for one offer. An offer of zero never leaves a crumb. When asking for
 * everything leaves one, an offer of `debt` leaves one too, and the offers that do form
 * a single block: from some amount up to `debt`.
 */
export function largestOffer(debt: bigint, quote: (maxRepay: bigint) => Quote): Offer {
  throw new Error("write your answer here");
}
