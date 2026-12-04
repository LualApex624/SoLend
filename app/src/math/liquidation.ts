// Mirror of `crates/solend-math/src/liquidation.rs`.
import { BPS, min, mulDiv, U64_MAX, WAD } from "./fixed.ts";
import { amountWorth, healthFactor, value, type Asset } from "./health.ts";

const CLOSE_FACTOR_BPS = 5_000n;
/**
 * Taken off a computed offer, so that a small fall of the collateral price does not turn
 * it into a crumb before it executes. The fall it absorbs is under this same share, about
 * half of it when half the collateral is seized. A refused offer only has to be quoted again.
 */
const OFFER_MARGIN_BPS = 50n;
/** Below this health factor the whole debt may be repaid. */
export const FULL_LIQUIDATION_HEALTH = (WAD / 100n) * 95n;

export interface LiquidationInput {
  debt: bigint;
  debtAsset: Asset;
  collateral: bigint;
  collateralAsset: Asset;
  thresholdBps: number;
  bonusBps: number;
  /** Smallest debt this position is held to, see `minimumDebt`. */
  minBorrow: bigint;
  /** Most the liquidator is willing to repay. */
  maxRepay: bigint;
}

export type LiquidationQuote =
  | { status: "ready"; repay: bigint; seize: bigint; badDebt: bigint }
  | { status: "healthy" | "nothing" | "dust" | "crumb" };

/** Prices both sides at mid: uncertainty alone must not liquidate anyone. */
export function quoteLiquidation(input: LiquidationInput): LiquidationQuote {
  const health = healthFactor(
    input.collateral,
    input.collateralAsset,
    input.thresholdBps,
    input.debt,
    input.debtAsset,
  );
  if (health === null || health >= WAD) return { status: "healthy" };

  const minimum = bindingMinimum(input);
  let repay = min(input.maxRepay, allowedRepayment(input, health, minimum));
  let seize = collateralFor(input, repay);
  if (seize > input.collateral) {
    // Not enough collateral: take it all and pay only what it is worth.
    repay = min(repay, repaymentForCollateral(input, input.collateral));
    seize = input.collateral;
  }
  if (repay === 0n || seize === 0n) return { status: "nothing" };

  const remaining = input.debt - repay;
  if (seize === input.collateral) return { status: "ready", repay, seize, badDebt: remaining };
  if (remaining > 0n) {
    if (remaining < minimum) return { status: "dust" };
    // A crumb left behind would postpone the write off of a debt it cannot pay.
    if (repaymentForCollateral(input, input.collateral - seize) < minimum) return { status: "crumb" };
  }
  return { status: "ready", repay, seize, badDebt: 0n };
}

/**
 * The offer that repays the most the program accepts. Under the close factor, asking
 * for everything can leave a crumb of collateral, which a smaller repayment avoids.
 */
export function largestOffer(input: Omit<LiquidationInput, "maxRepay">) {
  const offer = (maxRepay: bigint) => ({ maxRepay, quote: quoteLiquidation({ ...input, maxRepay }) });
  const everything = offer(U64_MAX);
  if (everything.quote.status !== "crumb") return everything;
  // The collateral left behind only shrinks as the repayment grows: bisect.
  let accepted = 0n;
  let refused = input.debt;
  while (refused - accepted > 1n) {
    const middle = (accepted + refused) / 2n;
    if (offer(middle).quote.status === "crumb") refused = middle;
    else accepted = middle;
  }
  return offer(accepted - mulDiv(accepted, OFFER_MARGIN_BPS, BPS, "down"));
}

/** The minimum binds only a debt that already reaches it. */
function bindingMinimum(input: LiquidationInput): bigint {
  return input.debt >= input.minBorrow ? input.minBorrow : 0n;
}

function allowedRepayment(input: LiquidationInput, health: bigint, minimum: bigint): bigint {
  const small = input.debt <= minimum * 2n;
  if (small || health < FULL_LIQUIDATION_HEALTH) return input.debt;
  return mulDiv(input.debt, CLOSE_FACTOR_BPS, BPS, "down");
}

/** Collateral owed for a repayment, bonus included, rounded against the liquidator. */
function collateralFor(input: LiquidationInput, repay: bigint): bigint {
  const repaid = value(repay, input.debtAsset.price.mid, input.debtAsset.decimals, "down");
  const rewarded = mulDiv(repaid, withBonus(input), BPS, "down");
  const { price, decimals } = input.collateralAsset;
  return amountWorth(rewarded, price.mid, decimals, "down");
}

/** Debt tokens that buy an amount of collateral once the bonus is deducted. */
function repaymentForCollateral(input: LiquidationInput, collateral: bigint): bigint {
  const { price, decimals } = input.collateralAsset;
  const worth = value(collateral, price.mid, decimals, "up");
  const beforeBonus = mulDiv(worth, BPS, withBonus(input), "up");
  const amount = amountWorth(beforeBonus, input.debtAsset.price.mid, input.debtAsset.decimals, "up");
  return min(amount, U64_MAX);
}

function withBonus(input: LiquidationInput): bigint {
  return BPS + BigInt(input.bonusBps);
}
