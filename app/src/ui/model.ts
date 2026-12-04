// Turns a snapshot into the figures the views show.
import type { MarketPool, MarketSnapshot } from "../chain/market.ts";
import type { BorrowRecord } from "../chain/positions.ts";
import type { Token } from "../math/intents.ts";
import { accruePool, poolRates, totalAssets, totalBorrows } from "../math/pool.ts";
import { assessPosition } from "../math/position.ts";
import { AppError } from "../appError.ts";

/** Seconds added when a figure bounds an amount: interest runs until execution. */
export const SIGNING_MARGIN = 60n;

export function tokenOf(pool: MarketPool): Token {
  return { symbol: pool.config.symbol, decimals: pool.data.decimals };
}

export function poolFigures(pool: MarketPool, now: bigint) {
  const state = accruePool(pool.data, now);
  return { state, supplied: totalAssets(state), borrowed: totalBorrows(state), ...poolRates(state) };
}

export function findPool(market: MarketSnapshot, address: string): MarketPool {
  const found = market.pools.find((pool) => pool.address === address);
  if (!found) throw new AppError("This position uses a pool missing from the deployment file.");
  return found;
}

/** Null when one of the two prices cannot be read at all. */
export function assess(market: MarketSnapshot, record: BorrowRecord, margin = 0n) {
  const collateral = findPool(market, record.collateralPool);
  const debt = findPool(market, record.debtPool);
  if (!collateral.asset || !debt.asset) return null;
  return assessPosition({
    collateralAmount: record.collateralAmount,
    scaledDebt: record.scaledDebt,
    collateralPool: collateral.data,
    debtPool: accruePool(debt.data, market.now + margin),
    collateralAsset: collateral.asset,
    debtAsset: debt.asset,
  });
}

/** Why an action that needs prices has to wait, or null. */
export function priceBlock(...pools: MarketPool[]): string | null {
  const bad = pools.find((pool) => pool.priceStatus !== "ok");
  return bad ? `${bad.config.symbol}: ${PRICE_PROBLEMS[bad.priceStatus as Problem]}` : null;
}

type Problem = Exclude<MarketPool["priceStatus"], "ok">;

export const PRICE_PROBLEMS: Record<Problem, string> = {
  stale: "the price is out of date. A new one has to be published first.",
  missing: "no price account was found.",
  "wrong-account": "the price account is not the one this pool trusts.",
  unverified: "the price is not fully verified.",
  invalid: "the price is not usable.",
  uncertain: "the price is too uncertain right now.",
};

export function priceAge(pool: MarketPool, now: bigint): string {
  if (!pool.quote) return "No price";
  const seconds = Number(now - pool.quote.publishTime);
  if (seconds < 90) return `Updated ${Math.max(seconds, 0)} s ago`;
  if (seconds < 5400) return `Updated ${Math.round(seconds / 60)} min ago`;
  return `Updated ${Math.round(seconds / 3600)} h ago`;
}

export function shortAddress(address: string): string {
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}
