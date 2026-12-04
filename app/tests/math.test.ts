// Expected figures come from the Rust tests, so both sides must agree digit for digit.
import { describe, expect, it } from "vitest";

import { debtAmount, repayment, scaledDebt } from "../src/math/debt.ts";
import { mulDiv, WAD } from "../src/math/fixed.ts";
import { borrowLimit, healthFactor, priceFromOracle, value } from "../src/math/health.ts";
import { largestOffer, quoteLiquidation, type LiquidationInput } from "../src/math/liquidation.ts";
import { accruePool, totalAssets, totalBorrows } from "../src/math/pool.ts";
import { borrowRate, supplyRate, utilization } from "../src/math/rate.ts";
import { assetsForShares, sharesForDeposit, sharesForWithdrawal } from "../src/math/shares.ts";
import { asset, DAY, SOL, START, U64_MAX, USDC, usdcPool } from "./fixtures.ts";

describe("fixed point", () => {
  it("rounds in the requested direction", () => {
    expect(mulDiv(10n, 1n, 3n, "down")).toBe(3n);
    expect(mulDiv(10n, 1n, 3n, "up")).toBe(4n);
  });

  it("refuses a zero divisor and a result wider than 128 bits", () => {
    expect(() => mulDiv(1n, 1n, 0n, "down")).toThrow(RangeError);
    expect(() => mulDiv(2n ** 127n, 2n, 1n, "down")).toThrow(RangeError);
  });
});

describe("rate curve", () => {
  const model = usdcPool().rateModel;

  it("reaches 10% at the kink and 30% two points of utilization later", () => {
    expect(utilization(2_000n * USDC, 8_000n * USDC)).toBe((WAD * 8n) / 10n);
    expect(borrowRate(model, (WAD * 8n) / 10n)).toBe(WAD / 10n);
    expect(borrowRate(model, (WAD * 9n) / 10n)).toBe(WAD / 5n);
  });

  it("is idle when nothing is borrowed", () => {
    expect(utilization(0n, 0n)).toBe(0n);
    expect(borrowRate(model, 0n)).toBe(WAD / 50n);
    expect(supplyRate(WAD / 50n, 0n, model.reserveFactorBps)).toBe(0n);
  });

  it("pays lenders the borrow interest minus the reserve cut", () => {
    expect(supplyRate(WAD / 10n, (WAD * 8n) / 10n, 1_000)).toBe((WAD * 72n) / 1000n);
  });
});

describe("shares", () => {
  it("mints the first deposit at a million shares per base unit", () => {
    expect(sharesForDeposit(10_000n * USDC, 0n, 0n)).toBe(10_000_000_000_000_000n);
  });

  it("rounds a withdrawal against the lender", () => {
    const shares = sharesForWithdrawal(1_000n * USDC, 10_000_000_000_000_000n, 10_355_068_493n);
    expect(shares).toBe(965_710_657_229_768n);
    expect(assetsForShares(shares, 10_000_000_000_000_000n, 10_355_068_493n)).toBe(1_000n * USDC);
  });
});

describe("debt and interest", () => {
  const borrowed = usdcPool({
    cash: 2_000n * USDC,
    totalScaledDebt: scaledDebt(8_000n * USDC, WAD),
    totalShares: 10_000_000_000_000_000n,
  });

  it("matches the walkthrough at day 180 and day 210", () => {
    const day180 = accruePool(borrowed, START + 180n * DAY);
    expect(day180.borrowIndex).toBe(1_049_315_068_493_150_685n);

    const payment = repayment(day180.totalScaledDebt, 2_000n * USDC, day180.borrowIndex);
    const repaid = {
      ...day180,
      // Bob repays 2 000, then Alice takes 1 000 out.
      cash: day180.cash + payment.amount - 1_000n * USDC,
      totalScaledDebt: day180.totalScaledDebt - payment.scaledReduction,
      totalShares: day180.totalShares - 965_710_657_229_768n,
    };
    expect(totalBorrows(repaid)).toBe(6_394_520_548n);

    const day210 = accruePool(repaid, START + 210n * DAY);
    expect(day210.borrowIndex).toBe(1_056_910_369_596_573_109n);
    expect(totalBorrows(day210)).toBe(6_440_806_274n);
    expect(day210.reservesWad).toBe(44_080_627_320_731_497_769_285_096n);
    expect(totalAssets(day210)).toBe(9_396_725_646n);
  });

  it("does not accrue backwards", () => {
    expect(accruePool(borrowed, START - 1n)).toEqual(borrowed);
  });

  it("caps a repayment at the debt", () => {
    const scaled = scaledDebt(100n * USDC, WAD);
    expect(repayment(scaled, U64_MAX, WAD)).toEqual({ amount: 100n * USDC, scaledReduction: scaled });
    expect(debtAmount(scaled, WAD)).toBe(100n * USDC);
  });
});

describe("valuation", () => {
  const sol150 = asset(150n, 9);
  const usdc1 = asset(1n, 6);

  it("takes collateral low and debt high when computing the limit", () => {
    expect(borrowLimit(100n * SOL, sol150, 7_000, usdc1)).toBe(10_479_020_979n);
  });

  it("rounds a one unit value down or up on request", () => {
    expect(value(1n, 15n, 1, "down")).toBe(1n);
    expect(value(1n, 15n, 1, "up")).toBe(2n);
  });

  it("has no health factor without debt", () => {
    expect(healthFactor(100n * SOL, sol150, 8_000, 0n, usdc1)).toBeNull();
  });

  it("matches the health factor of the walkthrough at 78 dollars", () => {
    const price = (dollars: bigint, decimals: number) => ({
      price: priceFromOracle(dollars * 100_000_000n, 0n, -8),
      decimals,
    });
    expect(healthFactor(100n * SOL, price(78n, 9), 8_000, 6_440_806_274n, price(1n, 6))).toBe(
      968_822_804_869_848_814n,
    );
  });
});

describe("liquidation quote", () => {
  const input = (solDollars: bigint, overrides: Partial<LiquidationInput> = {}): LiquidationInput => ({
    debt: 6_440_806_274n,
    debtAsset: asset(1n, 6),
    collateral: 100n * SOL,
    collateralAsset: asset(solDollars, 9),
    thresholdBps: 8_000,
    bonusBps: 500,
    minBorrow: 10n * USDC,
    maxRepay: U64_MAX,
    ...overrides,
  });

  it.each([
    ["half of a slightly unhealthy debt", input(78n), 3_220_403_137n, 43_351_580_690n, 0n],
    ["the whole debt when deeply unhealthy", input(75n), 6_440_806_274n, 90_171_287_836n, 0n],
    ["all the collateral and a bad debt", input(50n), 4_761_904_762n, 100n * SOL, 1_678_901_512n],
    ["no more than offered", input(78n, { maxRepay: 780n * USDC }), 780n * USDC, 10_500_000_000n, 0n],
  ])("takes %s", (_label, quoted, repay, seize, badDebt) => {
    expect(quoteLiquidation(quoted)).toEqual({ status: "ready", repay, seize, badDebt });
  });

  it("refuses a healthy position", () => {
    expect(quoteLiquidation(input(100n, { debt: 8_000n * USDC })).status).toBe("healthy");
  });

  it("refuses a repayment that seizes nothing", () => {
    expect(quoteLiquidation(input(78n, { maxRepay: 0n })).status).toBe("nothing");
  });

  it("refuses to leave a dust debt", () => {
    const quoted = input(75n, { maxRepay: 6_440_806_274n - USDC });
    expect(quoteLiquidation(quoted).status).toBe("dust");
  });

  it.each([
    [4_751_904_761n, "ready"],
    [4_751_904_763n, "crumb"],
    [4_761_904_761n, "crumb"],
  ])("offered %s against bad debt, answers %s", (maxRepay, status) => {
    expect(quoteLiquidation(input(50n, { maxRepay })).status).toBe(status);
  });

  it("keeps the close factor when the minimum is raised above the debt", () => {
    expect(quoteLiquidation(input(78n, { minBorrow: U64_MAX }))).toMatchObject({
      repay: 3_220_403_137n,
    });
  });
});

// Same figures as `under_the_close_factor_the_largest_offer_can_leave_a_crumb` in Rust.
describe("largest liquidation offer", () => {
  const nearTheMinimum: LiquidationInput = {
    debt: 205n * USDC,
    debtAsset: asset(1n, 6),
    collateral: 2_055_000_000n,
    collateralAsset: asset(100n, 9),
    thresholdBps: 9_500,
    bonusBps: 500,
    minBorrow: 100n * USDC,
    maxRepay: U64_MAX,
  };

  it("asks for everything when the program accepts that", () => {
    const input = { ...nearTheMinimum, collateral: 2_000_000_000n };

    expect(largestOffer(input)).toEqual({ maxRepay: U64_MAX, quote: quoteLiquidation(input) });
  });

  it("offers less when everything would leave a crumb, with room for the price to move", () => {
    expect(quoteLiquidation(nearTheMinimum).status).toBe("crumb");

    const { maxRepay, quote } = largestOffer(nearTheMinimum);

    // 1.05 SOL must stay: at most 95.714286 USDC, less half a percent.
    expect(maxRepay).toBe(95_235_715n);
    expect(quote).toMatchObject({ status: "ready", repay: maxRepay });
  });
});
