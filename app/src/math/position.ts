// What a borrow position allows, computed the way the program will judge it.
import { debtAmount, scaledDebt as toScaled } from "./debt.ts";
import { BPS, min, mulDiv, saturatingSub, WAD } from "./fixed.ts";
import {
  amountWorth,
  borrowLimit,
  healthFactor,
  lowerPrice,
  upperPrice,
  value,
  type Asset,
} from "./health.ts";
import { PAUSE_BORROW, totalBorrows, type PoolState } from "./pool.ts";

export interface PositionInput {
  collateralAmount: bigint;
  scaledDebt: bigint;
  collateralPool: PoolState;
  /** Already accrued up to the time of interest. */
  debtPool: PoolState;
  collateralAsset: Asset;
  debtAsset: Asset;
}

export type PositionStatus = "no-debt" | "healthy" | "over-limit" | "liquidatable";

export function assessPosition(input: PositionInput) {
  const { collateralAmount, collateralPool, debtPool, collateralAsset, debtAsset } = input;
  const debt = debtAmount(input.scaledDebt, debtPool.borrowIndex);
  const ltv = collateralPool.risk.ltvBps;
  const limit = borrowLimit(collateralAmount, collateralAsset, ltv, debtAsset);
  const health = healthFactor(
    collateralAmount,
    collateralAsset,
    collateralPool.risk.liquidationThresholdBps,
    debt,
    debtAsset,
  );
  const liquidationPrice = priceOfLiquidation(input, debt);

  let status: PositionStatus = "no-debt";
  if (health !== null) {
    if (health < WAD) status = "liquidatable";
    else status = debt > limit ? "over-limit" : "healthy";
  }

  return {
    debt,
    borrowLimit: limit,
    healthFactor: health,
    status,
    availableToBorrow: availableToBorrow(input, limit),
    withdrawableCollateral: withdrawableCollateral(input, debt),
    liquidationPrice,
    borrowLimitPrice: priceOfBorrowLimit(input, debt),
    fallToLiquidationBps: fallBps(collateralAsset.price.mid, liquidationPrice),
  };
}

export type PositionAssessment = ReturnType<typeof assessPosition>;

function availableToBorrow(input: PositionInput, limit: bigint): bigint {
  const { debtPool, scaledDebt } = input;
  if (debtPool.paused & PAUSE_BORROW) return 0n;
  const debt = debtAmount(scaledDebt, debtPool.borrowIndex);
  const capRoom = saturatingSub(debtPool.risk.borrowCap, totalBorrows(debtPool));
  let amount = min(min(saturatingSub(limit, debt), debtPool.cash), capRoom);
  // The program records the debt rounded up, which can take a unit or two more.
  const fits = (extra: bigint) => {
    const added = toScaled(extra, debtPool.borrowIndex);
    const owed = debtAmount(scaledDebt + added, debtPool.borrowIndex);
    const total = debtAmount(debtPool.totalScaledDebt + added, debtPool.borrowIndex);
    return owed <= limit && total <= debtPool.risk.borrowCap;
  };
  while (amount > 0n && !fits(amount)) amount -= 1n;
  return debt + amount < debtPool.risk.minBorrow ? 0n : amount;
}

function withdrawableCollateral(input: PositionInput, debt: bigint): bigint {
  const { collateralAmount, collateralAsset, collateralPool, debtAsset } = input;
  if (input.scaledDebt === 0n) return collateralAmount;
  const ltv = collateralPool.risk.ltvBps;
  const lower = lowerPrice(collateralAsset.price);
  if (ltv === 0 || lower === 0n) return 0n;

  const covers = (kept: bigint) => borrowLimit(kept, collateralAsset, ltv, debtAsset) >= debt;
  const owed = value(debt, upperPrice(debtAsset.price), debtAsset.decimals, "up");
  const needed = mulDiv(owed, BPS, BigInt(ltv), "up");
  let kept = amountWorth(needed, lower, collateralAsset.decimals, "up");
  // The estimate can miss by a rounding step in either direction.
  while (kept <= collateralAmount && !covers(kept)) kept += 1n;
  while (kept > 0n && covers(kept - 1n)) kept -= 1n;
  return saturatingSub(collateralAmount, kept);
}

/** Lowest collateral mid price at which the position cannot be liquidated. */
function priceOfLiquidation(input: PositionInput, debt: bigint): bigint | null {
  const { collateralAmount, collateralPool, collateralAsset, debtAsset } = input;
  const threshold = BigInt(collateralPool.risk.liquidationThresholdBps);
  if (debt === 0n || collateralAmount === 0n || threshold === 0n) return null;
  const owed = value(debt, debtAsset.price.mid, debtAsset.decimals, "up");
  const needed = mulDiv(owed, BPS, threshold, "up");
  return unitPrice(needed, collateralAmount, collateralAsset.decimals);
}

/** Collateral mid price under which the debt exceeds the loan to value limit. */
function priceOfBorrowLimit(input: PositionInput, debt: bigint): bigint | null {
  const { collateralAmount, collateralPool, collateralAsset, debtAsset } = input;
  const ltv = BigInt(collateralPool.risk.ltvBps);
  if (debt === 0n || collateralAmount === 0n || ltv === 0n) return null;
  const owed = value(debt, upperPrice(debtAsset.price), debtAsset.decimals, "up");
  const needed = mulDiv(owed, BPS, ltv, "up");
  const lower = unitPrice(needed, collateralAmount, collateralAsset.decimals);
  return lower + collateralAsset.price.confidence;
}

/** Price per whole token at which `amount` is worth `dollars`, rounded up. */
function unitPrice(dollars: bigint, amount: bigint, decimals: number): bigint {
  return mulDiv(dollars, 10n ** BigInt(decimals), amount, "up");
}

function fallBps(mid: bigint, floor: bigint | null): number | null {
  if (floor === null) return null;
  return Number((saturatingSub(mid, floor) * BPS) / mid);
}
