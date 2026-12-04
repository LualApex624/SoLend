// The market of `workflow/01-workflow-complet.md`, as the Rust tests build it.
import { WAD } from "../src/math/fixed.ts";
import { priceFromOracle, type Asset } from "../src/math/health.ts";
import type { PoolState } from "../src/math/pool.ts";

export const SOL = 1_000_000_000n;
export const USDC = 1_000_000n;
export const START = 1_000_000n;
export const DAY = 86_400n;
export const U64_MAX = 2n ** 64n - 1n;

/** A quote like the Rust tests publish it: 0.1% of confidence, exponent -8. */
export function asset(dollars: bigint, decimals: number): Asset {
  return { price: priceFromOracle(dollars * 100_000_000n, dollars * 100_000n, -8), decimals };
}

const rateModel = {
  baseRateBps: 200,
  slope1Bps: 1_000,
  slope2Bps: 10_000,
  kinkBps: 8_000,
  reserveFactorBps: 1_000,
};

export function usdcPool(overrides: Partial<PoolState> = {}): PoolState {
  return {
    decimals: 6,
    paused: 0,
    risk: {
      ltvBps: 0,
      liquidationThresholdBps: 0,
      liquidationBonusBps: 0,
      supplyCap: 1_000_000n * USDC,
      collateralCap: 0n,
      borrowCap: 800_000n * USDC,
      minBorrow: 10n * USDC,
    },
    rateModel,
    cash: 0n,
    totalScaledDebt: 0n,
    borrowIndex: WAD,
    reservesWad: 0n,
    totalShares: 0n,
    totalCollateral: 0n,
    lastAccrualTs: START,
    ...overrides,
  };
}

export function solPool(overrides: Partial<PoolState> = {}): PoolState {
  return {
    ...usdcPool(),
    decimals: 9,
    risk: {
      ltvBps: 7_000,
      liquidationThresholdBps: 8_000,
      liquidationBonusBps: 500,
      supplyCap: 100_000n * SOL,
      collateralCap: 100_000n * SOL,
      borrowCap: 50_000n * SOL,
      minBorrow: SOL / 10n,
    },
    ...overrides,
  };
}
