// Mirror of `crates/solend-math/src/rate.rs`.
import { bpsToWad, BPS, min, mulDiv, saturatingSub, WAD } from "./fixed.ts";

export interface RateModel {
  baseRateBps: number;
  slope1Bps: number;
  slope2Bps: number;
  kinkBps: number;
  reserveFactorBps: number;
}

/** Share of the supplied funds that is lent out, in WAD. */
export function utilization(cash: bigint, borrows: bigint): bigint {
  return borrows === 0n ? 0n : mulDiv(borrows, WAD, cash + borrows, "up");
}

/** Annual borrow rate in WAD: two slopes meeting at the kink. */
export function borrowRate(model: RateModel, used: bigint): bigint {
  const kink = bpsToWad(model.kinkBps);
  return (
    bpsToWad(model.baseRateBps) +
    mulDiv(min(used, kink), bpsToWad(model.slope1Bps), WAD, "up") +
    mulDiv(saturatingSub(used, kink), bpsToWad(model.slope2Bps), WAD, "up")
  );
}

export function supplyRate(rate: bigint, used: bigint, reserveFactorBps: number): bigint {
  const paid = mulDiv(rate, used, WAD, "down");
  return mulDiv(paid, BPS - BigInt(reserveFactorBps), BPS, "down");
}
