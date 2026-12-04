// What `update_risk_config` would change, from a pool configuration file somebody reviewed.
import type { MarketPool, MarketSnapshot } from "../../src/chain/market.ts";
import type { RiskConfigArgs } from "../../src/generated/solend/index.ts";
import { poolConfigOf, type PoolConfigEntry } from "./exports.ts";

const RATIOS = [
  ["ltvBps", 0xffff],
  ["liquidationThresholdBps", 0xffff],
  ["liquidationBonusBps", 0xffff],
] as const;
const AMOUNTS = ["supplyCap", "collateralCap", "borrowCap", "minBorrow"] as const;
const FILTERS = [
  ["maxPriceAgeSecs", 0xffff_ffff],
  ["maxConfidenceBps", 0xffff],
] as const;
const FIELDS = [...RATIOS.map(([name]) => name), ...AMOUNTS, ...FILTERS.map(([name]) => name)];
const U64_MAX = 2n ** 64n - 1n;

export interface RiskUpdate {
  symbol: string;
  pool: MarketPool;
  /** Field, value on chain, value in the file. */
  changes: [string, string, string][];
  /** The instruction replaces every parameter, so all of them are sent. */
  risk: RiskConfigArgs;
}

/** The program checks bounds and cooldowns itself: this only reads the file faithfully. */
export function planRiskUpdates(market: MarketSnapshot, file: unknown): RiskUpdate[] {
  const { version, pools: entries } = file as { version?: unknown; pools?: unknown };
  if (version !== 1 || !Array.isArray(entries)) {
    throw new Error("The file is not a pool configuration of version 1.");
  }
  const symbols = entries.map((entry: PoolConfigEntry) => entry.symbol);
  const repeated = symbols.find((symbol, index) => symbols.indexOf(symbol) !== index);
  if (repeated !== undefined) throw new Error(`The file lists ${repeated} more than once.`);
  const current = poolConfigOf(market).pools;
  return entries.flatMap((entry: PoolConfigEntry) => {
    const index = current.findIndex((pool) => pool.symbol === entry.symbol);
    if (index < 0) throw new Error(`The market has no pool named ${entry.symbol}.`);
    const risk = parse(entry);
    const changes = FIELDS.flatMap((field): [string, string, string][] => {
      const before = String(current[index]![field]);
      const after = String(entry[field]);
      return before === after ? [] : [[field, before, after]];
    });
    return changes.length ? [{ symbol: entry.symbol, pool: market.pools[index]!, changes, risk }] : [];
  });
}

function parse(entry: PoolConfigEntry): RiskConfigArgs {
  const refuse = (field: string): never => {
    throw new Error(`${entry.symbol}: ${field} is missing or out of range.`);
  };
  const integer = (field: keyof PoolConfigEntry, max: number): number => {
    const value = entry[field];
    return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max
      ? value
      : refuse(field);
  };
  const amount = (field: keyof PoolConfigEntry): bigint => {
    const value = entry[field];
    if (typeof value !== "string" || !/^(0|[1-9]\d{0,19})$/.test(value)) return refuse(field);
    return BigInt(value) <= U64_MAX ? BigInt(value) : refuse(field);
  };
  const [ltvBps, liquidationThresholdBps, liquidationBonusBps] = RATIOS.map(([name, max]) =>
    integer(name, max),
  );
  const [supplyCap, collateralCap, borrowCap, minBorrow] = AMOUNTS.map(amount);
  const [maxPriceAgeSecs, maxConfidenceBps] = FILTERS.map(([name, max]) => integer(name, max));
  return {
    ltvBps: ltvBps!,
    liquidationThresholdBps: liquidationThresholdBps!,
    liquidationBonusBps: liquidationBonusBps!,
    supplyCap: supplyCap!,
    collateralCap: collateralCap!,
    borrowCap: borrowCap!,
    minBorrow: minBorrow!,
    maxPriceAgeSecs: maxPriceAgeSecs!,
    maxConfidenceBps: maxConfidenceBps!,
  };
}
