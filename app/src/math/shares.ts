// Mirror of `crates/solend-math/src/shares.rs`.
import { mulDiv } from "./fixed.ts";

const VIRTUAL_SHARES = 1_000_000n;
const VIRTUAL_ASSETS = 1n;

export function sharesForDeposit(amount: bigint, totalShares: bigint, totalAssets: bigint): bigint {
  return mulDiv(amount, totalShares + VIRTUAL_SHARES, totalAssets + VIRTUAL_ASSETS, "down");
}

export function assetsForShares(shares: bigint, totalShares: bigint, totalAssets: bigint): bigint {
  return mulDiv(shares, totalAssets + VIRTUAL_ASSETS, totalShares + VIRTUAL_SHARES, "down");
}

export function sharesForWithdrawal(
  amount: bigint,
  totalShares: bigint,
  totalAssets: bigint,
): bigint {
  return mulDiv(amount, totalShares + VIRTUAL_SHARES, totalAssets + VIRTUAL_ASSETS, "up");
}
