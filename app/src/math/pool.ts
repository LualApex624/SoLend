// Read side of `programs/solend/src/state/pool.rs`: what a pool looks like at a given time.
import { debtAmount } from "./debt.ts";
import { BPS, mulDiv, saturatingSub, SECONDS_PER_YEAR, WAD } from "./fixed.ts";
import { borrowRate, supplyRate, utilization, type RateModel } from "./rate.ts";

export interface RiskParameters {
  ltvBps: number;
  liquidationThresholdBps: number;
  liquidationBonusBps: number;
  supplyCap: bigint;
  collateralCap: bigint;
  borrowCap: bigint;
  minBorrow: bigint;
}

export interface PoolState {
  decimals: number;
  paused: number;
  risk: RiskParameters;
  rateModel: RateModel;
  cash: bigint;
  totalScaledDebt: bigint;
  borrowIndex: bigint;
  reservesWad: bigint;
  totalShares: bigint;
  totalCollateral: bigint;
  lastAccrualTs: bigint;
}

export const PAUSE_DEPOSIT = 1;
export const PAUSE_COLLATERAL = 2;
export const PAUSE_BORROW = 4;

export function totalBorrows(pool: PoolState): bigint {
  return debtAmount(pool.totalScaledDebt, pool.borrowIndex);
}

/** What lenders own: liquidity plus loans minus reserves. */
export function totalAssets(pool: PoolState): bigint {
  const reserves = (pool.reservesWad + WAD - 1n) / WAD;
  return saturatingSub(pool.cash + totalBorrows(pool), reserves);
}

export function poolRates(pool: PoolState) {
  const used = utilization(pool.cash, totalBorrows(pool));
  const borrow = borrowRate(pool.rateModel, used);
  return { utilization: used, borrow, supply: supplyRate(borrow, used, pool.rateModel.reserveFactorBps) };
}

/** The pool as the program will see it at `now`, after it accrues interest. */
export function accruePool(pool: PoolState, now: bigint): PoolState {
  const elapsed = now - pool.lastAccrualTs;
  if (elapsed <= 0n) return pool;
  const { borrow } = poolRates(pool);
  const growth = mulDiv(pool.borrowIndex, borrow * elapsed, WAD * SECONDS_PER_YEAR, "up");
  const interestWad = mulDiv(pool.totalScaledDebt, growth, WAD, "up");
  const toReserves = mulDiv(interestWad, BigInt(pool.rateModel.reserveFactorBps), BPS, "up");
  return {
    ...pool,
    borrowIndex: pool.borrowIndex + growth,
    reservesWad: pool.reservesWad + toReserves,
    lastAccrualTs: now,
  };
}
