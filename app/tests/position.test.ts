// What the interface shows about a position, checked against the program rules.
import { describe, expect, it } from "vitest";

import { debtAmount, scaledDebt } from "../src/math/debt.ts";
import { WAD } from "../src/math/fixed.ts";
import { borrowLimit, healthFactor, type Asset } from "../src/math/health.ts";
import { lenderBalance, planWithdrawal } from "../src/math/lender.ts";
import { assessPosition, type PositionInput } from "../src/math/position.ts";
import { asset, DAY, SOL, solPool, START, USDC, usdcPool } from "./fixtures.ts";
import { accruePool } from "../src/math/pool.ts";

const sol150 = asset(150n, 9);
const usdc1 = asset(1n, 6);

function bob(owed: bigint, overrides: Partial<PositionInput> = {}): PositionInput {
  return {
    collateralAmount: 100n * SOL,
    scaledDebt: scaledDebt(owed, WAD),
    collateralPool: solPool(),
    debtPool: usdcPool({ cash: 10_000n * USDC - owed, totalScaledDebt: scaledDebt(owed, WAD) }),
    collateralAsset: sol150,
    debtAsset: usdc1,
    ...overrides,
  };
}

describe("position assessment", () => {
  it("lets a borrower without debt take back everything", () => {
    const view = assessPosition(bob(0n));

    expect(view.status).toBe("no-debt");
    expect(view.healthFactor).toBeNull();
    expect(view.liquidationPrice).toBeNull();
    expect(view.withdrawableCollateral).toBe(100n * SOL);
    // The pool only holds 10 000, less than the 10 479 the collateral would back.
    expect(view.availableToBorrow).toBe(10_000n * USDC);
  });

  it("finds exactly the collateral the program lets go", () => {
    expect(assessPosition(bob(8_000n * USDC)).withdrawableCollateral).toBe(23_656_990_323n);
  });

  it("counts accrued interest against what can be withdrawn", () => {
    const input = bob(8_000n * USDC);
    const later = assessPosition({ ...input, debtPool: accruePool(input.debtPool, START + DAY) });

    expect(later.withdrawableCollateral).toBeLessThan(23_656_990_323n);
  });

  it("offers a borrow amount the program accepts, and not one unit more", () => {
    const pool = usdcPool({
      cash: 100_000n * USDC,
      totalScaledDebt: scaledDebt(6_000n * USDC, 1_049_315_068_493_150_685n),
      borrowIndex: 1_049_315_068_493_150_685n,
    });
    const view = assessPosition(
      bob(0n, { scaledDebt: pool.totalScaledDebt, debtPool: pool }),
    );
    const limit = borrowLimit(100n * SOL, sol150, 7_000, usdc1);
    const owedAfter = (extra: bigint) =>
      debtAmount(pool.totalScaledDebt + scaledDebt(extra, pool.borrowIndex), pool.borrowIndex);

    expect(owedAfter(view.availableToBorrow)).toBeLessThanOrEqual(limit);
    expect(owedAfter(view.availableToBorrow + 1n)).toBeGreaterThan(limit);
  });

  it("respects the borrow cap of the pool", () => {
    const input = bob(0n);
    input.debtPool.risk = { ...input.debtPool.risk, borrowCap: 500n * USDC };

    expect(assessPosition(input).availableToBorrow).toBe(500n * USDC);
  });

  it("offers nothing when borrowing is paused or below the minimum", () => {
    const paused = bob(0n);
    paused.debtPool.paused = 4;
    const tiny = bob(0n, { collateralAmount: SOL / 100n });

    expect(assessPosition(paused).availableToBorrow).toBe(0n);
    expect(assessPosition(tiny).availableToBorrow).toBe(0n);
  });

  it("finds the collateral price where liquidation starts", () => {
    const view = assessPosition(bob(6_440_806_274n));
    const at = (mid: bigint): Asset => ({ price: { mid, confidence: 0n }, decimals: 9 });
    const health = (mid: bigint) =>
      healthFactor(100n * SOL, at(mid), 8_000, 6_440_806_274n, usdc1) as bigint;

    expect(view.liquidationPrice).toBe(80_510_078_425_000_000_000n);
    expect(health(80_510_078_425_000_000_000n)).toBeGreaterThanOrEqual(WAD);
    expect(health(80_510_078_424_999_999_999n)).toBeLessThan(WAD);
    expect(view.fallToLiquidationBps).toBe(4_632);
  });

  it("finds the price below which nothing more can be borrowed", () => {
    expect(assessPosition(bob(8_000n * USDC)).borrowLimitPrice).toBe(114_550_000_000_000_000_000n);
  });

  it.each([
    [150n, 8_000n * USDC, "healthy"],
    [110n, 8_000n * USDC, "over-limit"],
    [78n, 6_440_806_274n, "liquidatable"],
  ])("at %s dollars a debt of %s is %s", (dollars, owed, status) => {
    expect(assessPosition(bob(owed, { collateralAsset: asset(dollars, 9) })).status).toBe(status);
  });

  it("reports no remaining fall once liquidatable", () => {
    const view = assessPosition(bob(6_440_806_274n, { collateralAsset: asset(78n, 9) }));

    expect(view.fallToLiquidationBps).toBe(0);
  });
});

describe("lender withdrawal", () => {
  const shares = 10_000_000_000_000_000n;
  const pool = usdcPool({
    cash: 3_000n * USDC,
    totalScaledDebt: scaledDebt(7_000n * USDC, WAD),
    totalShares: shares,
  });

  it("values the shares at the pool exchange rate", () => {
    expect(lenderBalance(pool, shares)).toBe(10_000n * USDC);
  });

  it("burns every share when the whole balance is asked and available", () => {
    const idle = usdcPool({ cash: 10_000n * USDC, totalShares: shares });

    expect(planWithdrawal(idle, shares, 10_000n * USDC)).toEqual({
      status: "ready",
      shares,
      amount: 10_000n * USDC,
    });
  });

  it("burns just enough shares for a part of it", () => {
    expect(planWithdrawal(pool, shares, 1_000n * USDC)).toEqual({
      status: "ready",
      shares: 1_000_000_000_000_000n,
      amount: 1_000n * USDC,
    });
  });

  it("refuses more than the balance or than the pool holds", () => {
    expect(planWithdrawal(pool, shares, 10_001n * USDC).status).toBe("exceeds-balance");
    expect(planWithdrawal(pool, shares, 3_001n * USDC).status).toBe("exceeds-liquidity");
  });
});
