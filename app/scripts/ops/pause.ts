// What `set_pause` would change. Only new risk can be blocked: the program never stops
// repayments, withdrawals or liquidations.
import type { MarketPool, MarketSnapshot } from "../../src/chain/market.ts";
import { PAUSE_BORROW, PAUSE_COLLATERAL, PAUSE_DEPOSIT } from "../../src/math/pool.ts";

const ACTIONS = [
  ["deposit", PAUSE_DEPOSIT],
  ["collateral", PAUSE_COLLATERAL],
  ["borrow", PAUSE_BORROW],
] as const;

export interface PauseChange {
  symbol: string;
  pool: MarketPool;
  before: number;
  after: number;
}

export function blockedBy(flags: number): string {
  const names = ACTIONS.filter(([, flag]) => flags & flag).map(([name]) => name);
  return names.length ? names.join(", ") : "nothing";
}

/** The instruction replaces all the flags of a pool, so `block` is the whole wanted state. */
export function planPause(market: MarketSnapshot, input: { block: string; pool?: string }): PauseChange[] {
  const after = parseFlags(input.block);
  const pools = market.pools.filter(
    (pool) => input.pool === undefined || pool.config.symbol === input.pool,
  );
  if (pools.length === 0) throw new Error(`The market has no pool named ${input.pool}.`);
  return pools
    .filter((pool) => pool.data.paused !== after)
    .map((pool) => ({ symbol: pool.config.symbol, pool, before: pool.data.paused, after }));
}

function parseFlags(block: string): number {
  if (block === "none") return 0;
  const names = block === "all" ? ACTIONS.map(([name]) => name) : block.split(",");
  return names.reduce((flags, name) => {
    const action = ACTIONS.find(([known]) => known === name);
    if (!action) throw new Error("--block takes all, none, or a list among deposit, collateral, borrow.");
    return flags | action[1];
  }, 0);
}
