import { describe, expect, it } from "vitest";

import { WAD } from "../src/math/fixed.ts";
import {
  formatAmount,
  formatBps,
  formatHealth,
  formatPercent,
  formatUsd,
  parseAmount,
  toInputValue,
} from "../src/math/format.ts";

describe("parsing an amount", () => {
  it.each([
    ["1", 9, 1_000_000_000n],
    ["0.000000001", 9, 1n],
    [" 12.5 ", 6, 12_500_000n],
    [".5", 6, 500_000n],
    ["7.", 6, 7_000_000n],
    // Both lose a unit when they go through a floating point number.
    ["8.2", 6, 8_200_000n],
    ["9007199.254740993", 9, 9_007_199_254_740_993n],
    ["18446744073709.551615", 6, 18_446_744_073_709_551_615n],
  ])("reads %j", (text, decimals, expected) => {
    expect(parseAmount(text, decimals)).toEqual({ ok: true, amount: expected });
  });

  it.each([
    ["", "Enter an amount."],
    ["0", "The amount must be greater than zero."],
    ["-1", "Use digits and a decimal point only."],
    ["1,5", "Use digits and a decimal point only."],
    ["1e6", "Use digits and a decimal point only."],
    [".", "Use digits and a decimal point only."],
    ["0.0000001", "This token has 6 decimals."],
    ["99999999999999999999", "The amount is too large."],
  ])("rejects %j", (text, message) => {
    expect(parseAmount(text, 6)).toEqual({ ok: false, message });
  });
});

describe("showing figures", () => {
  it("groups thousands and never rounds a balance up", () => {
    expect(formatAmount(6_440_806_274n, 6, 2)).toBe("6,440.80");
    expect(formatAmount(1_000_000_000_000n, 9, 4)).toBe("1,000.0000");
    expect(formatAmount(5n, 0, 2)).toBe("5");
  });

  it("marks a positive balance too small for the precision", () => {
    expect(formatAmount(1n, 9, 4)).toBe("<0.0001");
  });

  it("writes an editable value without grouping", () => {
    expect(toInputValue(6_440_806_274n, 6)).toBe("6440.806274");
    expect(toInputValue(5_000_000n, 6)).toBe("5");
  });

  it("formats dollars, rates and basis points", () => {
    expect(formatUsd(80_510_078_425_000_000_000n)).toBe("$80.51");
    expect(formatPercent((WAD * 12n) / 100n)).toBe("12.00%");
    expect(formatBps(4_632)).toBe("46.32%");
  });

  it("never lets an unhealthy position read as 1.00", () => {
    expect(formatHealth(WAD - 1n)).toBe("0.99");
    expect(formatHealth(WAD)).toBe("1.00");
    expect(formatHealth(1_863_121_000_000_000_000n)).toBe("1.86");
    expect(formatHealth(5_000n * WAD)).toBe(">100");
    expect(formatHealth(null)).toBe("No debt");
  });
});
