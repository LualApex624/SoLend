// How much debt each fall of the collateral price would open to liquidation.
import { WAD } from "./fixed.ts";
import { healthFactor, value, type Asset } from "./health.ts";

export interface ExposedPosition {
  collateral: bigint;
  collateralAsset: Asset;
  thresholdBps: number;
  debt: bigint;
  debtAsset: Asset;
}

export function exposureAtDrops(positions: ExposedPosition[], dropPercents: number[]) {
  return dropPercents.map((dropPercent) => {
    const exposed = positions.filter((position) => {
      const { price, decimals } = position.collateralAsset;
      const mid = (price.mid * BigInt(100 - dropPercent)) / 100n;
      const health = healthFactor(
        position.collateral,
        { decimals, price: { mid, confidence: 0n } },
        position.thresholdBps,
        position.debt,
        position.debtAsset,
      );
      return health !== null && health < WAD;
    });
    return {
      dropPercent,
      positions: exposed.length,
      debtValue: exposed.reduce(
        (sum, { debt, debtAsset }) =>
          sum + value(debt, debtAsset.price.mid, debtAsset.decimals, "up"),
        0n,
      ),
    };
  });
}
