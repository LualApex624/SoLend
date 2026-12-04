// Mirror of `crates/solend-math/src/health.rs`. Dollar values carry 18 decimals.
import { BPS, min, mulDiv, saturatingSub, U128_MAX, U64_MAX, WAD, type Rounding } from "./fixed.ts";

export interface Price {
  mid: bigint;
  confidence: bigint;
}

export interface Asset {
  price: Price;
  decimals: number;
}

export function priceFromOracle(price: bigint, confidence: bigint, exponent: number): Price {
  const factor = 10n ** BigInt(exponent + 18);
  return { mid: price * factor, confidence: confidence * factor };
}

/** Bottom of the uncertainty range, used to value collateral before taking risk. */
export function lowerPrice(price: Price): bigint {
  return saturatingSub(price.mid, price.confidence);
}

/** Top of the uncertainty range, used to value debt before taking risk. */
export function upperPrice(price: Price): bigint {
  return price.mid + price.confidence;
}

export function value(amount: bigint, price: bigint, decimals: number, rounding: Rounding): bigint {
  return mulDiv(amount, price, 10n ** BigInt(decimals), rounding);
}

/** Base units worth a dollar value, the inverse of `value`. */
export function amountWorth(
  dollars: bigint,
  price: bigint,
  decimals: number,
  rounding: Rounding,
): bigint {
  return saturating(() => mulDiv(dollars, 10n ** BigInt(decimals), price, rounding));
}

export function borrowLimit(
  collateral: bigint,
  collateralAsset: Asset,
  ltvBps: number,
  debtAsset: Asset,
): bigint {
  const worth = value(collateral, lowerPrice(collateralAsset.price), collateralAsset.decimals, "down");
  const maxDebtValue = mulDiv(worth, BigInt(ltvBps), BPS, "down");
  const limit = amountWorth(maxDebtValue, upperPrice(debtAsset.price), debtAsset.decimals, "down");
  return min(limit, U64_MAX);
}

/** Collateral value times threshold over debt value, at mid prices. Null without debt. */
export function healthFactor(
  collateral: bigint,
  collateralAsset: Asset,
  thresholdBps: number,
  debt: bigint,
  debtAsset: Asset,
): bigint | null {
  if (debt === 0n) return null;
  const worth = value(collateral, collateralAsset.price.mid, collateralAsset.decimals, "down");
  const weighted = mulDiv(worth, BigInt(thresholdBps), BPS, "down");
  const owed = value(debt, debtAsset.price.mid, debtAsset.decimals, "up");
  return saturating(() => mulDiv(weighted, WAD, owed, "down"));
}

/** A quotient too large to store is, for a limit or a ratio, as good as unbounded. */
function saturating(quotient: () => bigint): bigint {
  try {
    return quotient();
  } catch (error) {
    if (error instanceof RangeError && error.message.includes("128 bits")) return U128_MAX;
    throw error;
  }
}
