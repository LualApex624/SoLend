// Checks run before a transaction is built. The program remains the authority, these
// only spare the user a signature that would be refused, with a clearer reason.
import { BPS, saturatingSub, U64_MAX } from "./fixed.ts";
import { formatAmount, parseAmount, toInputValue } from "./format.ts";
import { planWithdrawal } from "./lender.ts";
import type { LiquidationQuote } from "./liquidation.ts";
import type { PositionAssessment } from "./position.ts";
import {
  PAUSE_BORROW,
  PAUSE_COLLATERAL,
  PAUSE_DEPOSIT,
  totalAssets,
  type PoolState,
} from "./pool.ts";
import { sharesForDeposit } from "./shares.ts";

/** Room left for the exchange rate to move between preview and execution. */
const TOLERANCE_BPS = 10n;
/** A liquidation price moves faster than a share price. */
const LIQUIDATION_TOLERANCE_BPS = 50n;

export interface Token {
  symbol: string;
  decimals: number;
}

export type Check<T> = ({ ok: true } & T) | { ok: false; message: string };

const refuse = (message: string) => ({ ok: false, message }) as const;

function grouped(amount: bigint, decimals: number): string {
  const [whole, fraction] = toInputValue(amount, decimals).split(".");
  return `${formatAmount(BigInt(whole ?? "0"), 0, 0)}${fraction ? `.${fraction}` : ""}`;
}

/** An amount with its symbol, grouped, without trailing zeros. */
export function describeAmount(amount: bigint, token: Token): string {
  return `${grouped(amount, token.decimals)} ${token.symbol}`;
}

const LIQUIDATION_REFUSALS = {
  healthy: "This position is healthy.",
  dust: "This repayment would leave a debt below the pool minimum.",
  crumb: "This would leave too little collateral under the remaining debt. Repay a little less.",
  nothing: "This repayment is too small to seize any collateral.",
} as const;

const withMargin = (amount: bigint, bps: bigint) => (amount * (BPS - bps)) / BPS;

export function checkSupply(input: {
  pool: PoolState;
  token: Token;
  wallet: bigint;
  text: string;
}): Check<{ amount: bigint; shares: bigint; minSharesOut: bigint }> {
  const { pool, token, wallet, text } = input;
  if (pool.paused & PAUSE_DEPOSIT) return refuse("Deposits are paused for this pool.");
  const parsed = parseAmount(text, token.decimals);
  if (!parsed.ok) return parsed;
  const { amount } = parsed;
  if (amount > wallet) return refuse(`You only hold ${describeAmount(wallet, token)}.`);
  const assets = totalAssets(pool);
  const room = saturatingSub(pool.risk.supplyCap, assets);
  if (amount > room) return refuse(`The pool accepts ${describeAmount(room, token)} more at most.`);
  const shares = sharesForDeposit(amount, pool.totalShares, assets);
  if (shares === 0n) return refuse("This deposit is too small to mint a share.");
  return { ok: true, amount, shares, minSharesOut: withMargin(shares, TOLERANCE_BPS) };
}

export function checkWithdraw(input: {
  pool: PoolState;
  token: Token;
  shares: bigint;
  text: string;
}): Check<{ amount: bigint; shares: bigint; minAmountOut: bigint }> {
  const { pool, token, text } = input;
  const parsed = parseAmount(text, token.decimals);
  if (!parsed.ok) return parsed;
  const plan = planWithdrawal(pool, input.shares, parsed.amount);
  if (plan.status === "exceeds-balance") return refuse("This is more than you have supplied.");
  if (plan.status === "exceeds-liquidity") {
    return refuse(
      `The pool only has ${describeAmount(pool.cash, token)} available until borrowers repay.`,
    );
  }
  return {
    ok: true,
    amount: plan.amount,
    shares: plan.shares,
    minAmountOut: withMargin(plan.amount, TOLERANCE_BPS),
  };
}

export function checkAddCollateral(input: {
  pool: PoolState;
  token: Token;
  wallet: bigint;
  text: string;
}): Check<{ amount: bigint }> {
  const { pool, token, wallet, text } = input;
  if (pool.risk.liquidationThresholdBps === 0) {
    return refuse(`${token.symbol} cannot be used as collateral.`);
  }
  if (pool.paused & PAUSE_COLLATERAL) return refuse("New collateral is paused for this pool.");
  const parsed = parseAmount(text, token.decimals);
  if (!parsed.ok) return parsed;
  if (parsed.amount > wallet) return refuse(`You only hold ${describeAmount(wallet, token)}.`);
  const room = saturatingSub(pool.risk.collateralCap, pool.totalCollateral);
  if (parsed.amount > room) {
    return refuse(`The pool accepts ${describeAmount(room, token)} more collateral at most.`);
  }
  return { ok: true, amount: parsed.amount };
}

export function checkRemoveCollateral(input: {
  view: Pick<PositionAssessment, "withdrawableCollateral">;
  token: Token;
  text: string;
}): Check<{ amount: bigint }> {
  const { view, token, text } = input;
  const parsed = parseAmount(text, token.decimals);
  if (!parsed.ok) return parsed;
  const free = view.withdrawableCollateral;
  if (parsed.amount > free) {
    return refuse(`You can withdraw ${describeAmount(free, token)} at most.`);
  }
  return { ok: true, amount: parsed.amount };
}

export function checkBorrow(input: {
  view: PositionAssessment;
  pool: PoolState;
  token: Token;
  text: string;
}): Check<{ amount: bigint }> {
  const { view, pool, token, text } = input;
  if (pool.paused & PAUSE_BORROW) return refuse("Borrowing is paused for this pool.");
  const parsed = parseAmount(text, token.decimals);
  if (!parsed.ok) return parsed;
  const available = view.availableToBorrow;
  if (parsed.amount > available) {
    return refuse(`You can borrow ${describeAmount(available, token)} at most.`);
  }
  if (view.debt + parsed.amount < pool.risk.minBorrow) {
    return refuse(`A debt must be at least ${describeAmount(pool.risk.minBorrow, token)}.`);
  }
  return { ok: true, amount: parsed.amount };
}

export function checkRepay(input: {
  /** Debt expected by the time of execution: reaching it repays everything. */
  debt: bigint;
  /** Debt as it is now: the least a partial repayment may find. */
  debtNow: bigint;
  minBorrow: bigint;
  token: Token;
  wallet: bigint;
  text: string;
}): Check<{ amount: bigint; clears: boolean }> {
  const { debt, debtNow, minBorrow, token, wallet, text } = input;
  if (debt === 0n) return refuse("This position has no debt.");
  const parsed = parseAmount(text, token.decimals);
  if (!parsed.ok) return parsed;
  const clears = parsed.amount >= debt;
  const needed = clears ? debt : parsed.amount;
  if (needed > wallet) return refuse(`You only hold ${describeAmount(wallet, token)}.`);
  // A debt already under the minimum, after the pool lowered then raised it, may shrink.
  if (!clears && debtNow >= minBorrow && debtNow - parsed.amount < minBorrow) {
    return refuse(
      `This would leave less than ${describeAmount(minBorrow, token)} of debt. Repay less, or everything.`,
    );
  }
  // The program caps the transfer at the debt, so "everything" survives new interest.
  return { ok: true, amount: clears ? U64_MAX : parsed.amount, clears };
}

export function checkLiquidation(input: {
  quote: LiquidationQuote;
  token: Token;
  wallet: bigint;
}): Check<{ repay: bigint; seize: bigint; minCollateralOut: bigint }> {
  const { quote, token, wallet } = input;
  if (quote.status !== "ready") return refuse(LIQUIDATION_REFUSALS[quote.status]);
  if (quote.repay > wallet) {
    const needed = describeAmount(quote.repay, token);
    return refuse(`You need ${needed} and hold ${grouped(wallet, token.decimals)}.`);
  }
  return {
    ok: true,
    repay: quote.repay,
    seize: quote.seize,
    minCollateralOut: withMargin(quote.seize, LIQUIDATION_TOLERANCE_BPS),
  };
}
