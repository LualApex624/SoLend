// What the app refuses before asking for a signature, and what it sends otherwise.
import { describe, expect, it } from "vitest";

import { scaledDebt } from "../src/math/debt.ts";
import { WAD } from "../src/math/fixed.ts";
import {
  checkAddCollateral,
  checkBorrow,
  checkLiquidation,
  checkRemoveCollateral,
  checkRepay,
  checkSupply,
  checkWithdraw,
} from "../src/math/intents.ts";
import { assessPosition } from "../src/math/position.ts";
import { asset, SOL, solPool, U64_MAX, USDC, usdcPool } from "./fixtures.ts";

const token = { symbol: "USDC", decimals: 6 };
const sol = { symbol: "SOL", decimals: 9 };

describe("supply", () => {
  const pool = usdcPool();

  it("protects the share price with a 0.1% floor", () => {
    expect(checkSupply({ pool, token, wallet: 100n * USDC, text: "10" })).toEqual({
      ok: true,
      amount: 10n * USDC,
      shares: 10_000_000_000_000n,
      minSharesOut: 9_990_000_000_000n,
    });
  });

  it.each([
    ["101", "You only hold 100 USDC."],
    ["abc", "Use digits and a decimal point only."],
  ])("refuses %s", (text, message) => {
    expect(checkSupply({ pool, token, wallet: 100n * USDC, text })).toEqual({ ok: false, message });
  });

  it("refuses a paused pool and an exceeded cap", () => {
    const paused = usdcPool({ paused: 1 });
    const capped = usdcPool();
    capped.risk = { ...capped.risk, supplyCap: 5n * USDC };

    expect(checkSupply({ pool: paused, token, wallet: USDC, text: "1" }).ok).toBe(false);
    expect(checkSupply({ pool: capped, token, wallet: 100n * USDC, text: "6" })).toEqual({
      ok: false,
      message: "The pool accepts 5 USDC more at most.",
    });
  });
});

describe("withdraw", () => {
  const shares = 10_000_000_000_000_000n;
  const pool = usdcPool({ cash: 3_000n * USDC, totalScaledDebt: scaledDebt(7_000n * USDC, WAD), totalShares: shares });

  it("turns an amount into shares and a minimum out", () => {
    expect(checkWithdraw({ pool, token, shares, text: "1000" })).toEqual({
      ok: true,
      amount: 1_000n * USDC,
      shares: 1_000_000_000_000_000n,
      minAmountOut: 999_000_000n,
    });
  });

  it("says when the pool lacks cash", () => {
    expect(checkWithdraw({ pool, token, shares, text: "4000" })).toEqual({
      ok: false,
      message: "The pool only has 3,000 USDC available until borrowers repay.",
    });
  });
});

describe("collateral", () => {
  it("only accepts a collateral asset within its cap", () => {
    const wallet = 10n * SOL;

    expect(checkAddCollateral({ pool: solPool(), token: sol, wallet, text: "2" })).toEqual({
      ok: true,
      amount: 2n * SOL,
    });
    expect(checkAddCollateral({ pool: usdcPool(), token, wallet, text: "2" }).ok).toBe(false);
  });
});

const view = (owed: bigint) =>
  assessPosition({
    collateralAmount: 100n * SOL,
    scaledDebt: scaledDebt(owed, WAD),
    collateralPool: solPool(),
    debtPool: usdcPool({ cash: 10_000n * USDC - owed, totalScaledDebt: scaledDebt(owed, WAD) }),
    collateralAsset: asset(150n, 9),
    debtAsset: asset(1n, 6),
  });

describe("remove collateral", () => {
  it("stops at what the loan to value leaves free", () => {
    const check = checkRemoveCollateral({ view: view(8_000n * USDC), token: sol, text: "24" });

    expect(check).toEqual({ ok: false, message: "You can withdraw 23.656990323 SOL at most." });
  });

  it("accepts an amount below it", () => {
    expect(checkRemoveCollateral({ view: view(8_000n * USDC), token: sol, text: "23" })).toEqual({
      ok: true,
      amount: 23n * SOL,
    });
  });
});

describe("borrow", () => {
  const pool = usdcPool({ cash: 10_000n * USDC });

  it("accepts an amount within the limit", () => {
    expect(checkBorrow({ view: view(0n), pool, token, text: "8000" })).toEqual({
      ok: true,
      amount: 8_000n * USDC,
    });
  });

  it.each([
    ["10001", "You can borrow 10,000 USDC at most."],
    ["5", "A debt must be at least 10 USDC."],
  ])("refuses %s", (text, message) => {
    expect(checkBorrow({ view: view(0n), pool, token, text })).toEqual({ ok: false, message });
  });
});

describe("repay", () => {
  const input = {
    debt: 8_000n * USDC,
    debtNow: 8_000n * USDC,
    minBorrow: 10n * USDC,
    token,
    wallet: 20_000n * USDC,
  };

  it("sends the largest number to clear a debt that is still growing", () => {
    expect(checkRepay({ ...input, text: "8000" })).toEqual({
      ok: true,
      amount: U64_MAX,
      clears: true,
    });
  });

  it("accepts a partial repayment that leaves a real debt", () => {
    expect(checkRepay({ ...input, text: "100" })).toEqual({
      ok: true,
      amount: 100n * USDC,
      clears: false,
    });
  });

  it("accepts a repayment that leaves exactly the minimum", () => {
    expect(checkRepay({ ...input, text: "7990" })).toMatchObject({ ok: true });
  });

  it("judges what is left on the debt as it is now, not on the interest to come", () => {
    // A minute of interest is expected, but the transaction may run before any of it.
    const growing = { ...input, debt: input.debtNow + 1_523n };

    expect(checkRepay({ ...growing, text: "7990.001" })).toMatchObject({ ok: false });
  });

  it("lets a debt below a raised minimum shrink", () => {
    expect(checkRepay({ ...input, minBorrow: U64_MAX, text: "100" })).toMatchObject({ ok: true });
  });

  it.each([
    [{ text: "7995" }, "This would leave less than 10 USDC of debt. Repay less, or everything."],
    [{ text: "8000", wallet: 100n * USDC }, "You only hold 100 USDC."],
    [{ text: "1", debt: 0n, debtNow: 0n }, "This position has no debt."],
  ])("refuses %o", (change, message) => {
    expect(checkRepay({ ...input, ...change })).toEqual({ ok: false, message });
  });
});

describe("liquidation", () => {
  const quote = { status: "ready", repay: 780n * USDC, seize: 10_500_000_000n, badDebt: 0n } as const;

  it("demands almost the quoted collateral", () => {
    expect(checkLiquidation({ quote, token, wallet: 1_000n * USDC })).toEqual({
      ok: true,
      repay: 780n * USDC,
      seize: 10_500_000_000n,
      minCollateralOut: 10_447_500_000n,
    });
  });

  it.each([
    [
      { status: "crumb" },
      "This would leave almost no collateral under a debt it cannot pay. Repay a little more.",
    ],
    [{ status: "healthy" }, "This position is healthy."],
    [{ status: "dust" }, "This repayment would leave a debt below the pool minimum."],
    [{ status: "nothing" }, "This repayment is too small to seize any collateral."],
  ] as const)("explains a %o quote", (refused, message) => {
    expect(checkLiquidation({ quote: refused, token, wallet: 0n })).toEqual({ ok: false, message });
  });

  it("requires the tokens to repay with", () => {
    expect(checkLiquidation({ quote, token, wallet: USDC })).toEqual({
      ok: false,
      message: "You need 780 USDC and hold 1.",
    });
  });
});
