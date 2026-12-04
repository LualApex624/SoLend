// What a lender owns and what a withdrawal costs in shares.
import { min } from "./fixed.ts";
import { totalAssets, type PoolState } from "./pool.ts";
import { assetsForShares, sharesForWithdrawal } from "./shares.ts";

export function lenderBalance(pool: PoolState, shares: bigint): bigint {
  return assetsForShares(shares, pool.totalShares, totalAssets(pool));
}

export type WithdrawalPlan =
  | { status: "ready"; shares: bigint; amount: bigint }
  | { status: "exceeds-balance" }
  | { status: "exceeds-liquidity" };

export function planWithdrawal(pool: PoolState, owned: bigint, amount: bigint): WithdrawalPlan {
  const balance = lenderBalance(pool, owned);
  if (amount > balance) return { status: "exceeds-balance" };
  if (amount > pool.cash) return { status: "exceeds-liquidity" };
  const assets = totalAssets(pool);
  // Asking for everything burns everything, so no unusable share stays behind.
  const shares =
    amount === balance
      ? owned
      : min(owned, sharesForWithdrawal(amount, pool.totalShares, assets));
  return { status: "ready", shares, amount: assetsForShares(shares, pool.totalShares, assets) };
}
