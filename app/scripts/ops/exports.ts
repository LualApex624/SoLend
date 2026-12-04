// What the chain holds, written in the shapes of `contracts/` for the risk engine.
import type { MarketPool, MarketSnapshot } from "../../src/chain/market.ts";
import type { BorrowRecord } from "../../src/chain/positions.ts";
import { debtAmount } from "../../src/math/debt.ts";
import { accruePool } from "../../src/math/pool.ts";
import { findPool } from "../../src/ui/model.ts";

export interface PoolConfigEntry {
  symbol: string;
  ltvBps: number;
  liquidationThresholdBps: number;
  liquidationBonusBps: number;
  supplyCap: string;
  collateralCap: string;
  borrowCap: string;
  minBorrow: string;
  maxPriceAgeSecs: number;
  maxConfidenceBps: number;
  lastThresholdDecreaseAt?: number;
}

export interface PoolConfigFile {
  version: 1;
  pools: PoolConfigEntry[];
}

/** The name the risk engine knows an asset by. */
export function riskSymbol(pool: MarketPool): string {
  return pool.config.riskSymbol ?? pool.config.symbol;
}

export function poolConfigOf(market: MarketSnapshot): PoolConfigFile {
  const pools = market.pools.map((pool): PoolConfigEntry => {
    const { risk, lastThresholdDecreaseTs } = pool.data;
    return {
      symbol: riskSymbol(pool),
      ltvBps: risk.ltvBps,
      liquidationThresholdBps: risk.liquidationThresholdBps,
      liquidationBonusBps: risk.liquidationBonusBps,
      supplyCap: String(risk.supplyCap),
      collateralCap: String(risk.collateralCap),
      borrowCap: String(risk.borrowCap),
      minBorrow: String(risk.minBorrow),
      maxPriceAgeSecs: risk.maxPriceAgeSecs,
      maxConfidenceBps: risk.maxConfidenceBps,
      // The cooldown of the program, so that apply counts from the real change.
      lastThresholdDecreaseAt: Number(lastThresholdDecreaseTs),
    };
  });
  return { version: 1, pools };
}

export function positionsOf(market: MarketSnapshot, records: BorrowRecord[]) {
  const positions = records
    .filter((record) => record.scaledDebt > 0n)
    .map((record) => {
      const collateral = findPool(market, record.collateralPool);
      const debt = findPool(market, record.debtPool);
      const owed = debtAmount(record.scaledDebt, accruePool(debt.data, market.now).borrowIndex);
      return {
        owner: record.owner,
        collateralSymbol: riskSymbol(collateral),
        collateralAmount: units(record.collateralAmount, collateral.data.decimals),
        debtSymbol: riskSymbol(debt),
        debtAmount: units(owed, debt.data.decimals),
        liquidationThresholdBps: collateral.data.risk.liquidationThresholdBps,
        liquidationBonusBps: collateral.data.risk.liquidationBonusBps,
      };
    });
  return { version: 1, takenAt: new Date(Number(market.now) * 1000).toISOString(), positions };
}

/** Token units as a float, which is enough for risk statistics and for nothing else. */
function units(amount: bigint, decimals: number): number {
  return Number(amount) / 10 ** decimals;
}
