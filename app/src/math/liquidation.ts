// Mirror of `crates/solend-math/src/liquidation.rs`.
import { BPS, min, mulDiv, U64_MAX, WAD } from "./fixed.ts";
import { amountWorth, healthFactor, value, type Asset } from "./health.ts";

const CLOSE_FACTOR_BPS = 5_000n;
/** Below this health factor the whole debt may be repaid. */
export const FULL_LIQUIDATION_HEALTH = (WAD / 100n) * 95n;

export interface LiquidationInput {
  debt: bigint;
  debtAsset: Asset;
  collateral: bigint;
  collateralAsset: Asset;
  thresholdBps: number;
  bonusBps: number;
  minBorrow: bigint;
  /** Most the liquidator is willing to repay. */
  maxRepay: bigint;
}

export type LiquidationQuote =
  | { status: "ready"; repay: bigint; seize: bigint; badDebt: bigint }
  | { status: "healthy" | "nothing" | "dust" };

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

  let repay = min(input.maxRepay, allowedRepayment(input, health));
  let seize = collateralFor(input, repay);
  if (seize > input.collateral) {
    // Not enough collateral: take it all and pay only what it is worth.
    repay = min(repay, repaymentForAllCollateral(input));
    seize = input.collateral;
  }
  if (repay === 0n || seize === 0n) return { status: "nothing" };

  const remaining = input.debt - repay;
  if (seize === input.collateral) return { status: "ready", repay, seize, badDebt: remaining };
  if (remaining > 0n && remaining < input.minBorrow) return { status: "dust" };
  return { status: "ready", repay, seize, badDebt: 0n };
}

function allowedRepayment(input: LiquidationInput, health: bigint): bigint {
  const small = input.debt <= input.minBorrow * 2n;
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

function repaymentForAllCollateral(input: LiquidationInput): bigint {
  const { price, decimals } = input.collateralAsset;
  const worth = value(input.collateral, price.mid, decimals, "up");
  const beforeBonus = mulDiv(worth, BPS, withBonus(input), "up");
  const amount = amountWorth(beforeBonus, input.debtAsset.price.mid, input.debtAsset.decimals, "up");
  return min(amount, U64_MAX);
}

function withBonus(input: LiquidationInput): bigint {
  return BPS + BigInt(input.bonusBps);
}
