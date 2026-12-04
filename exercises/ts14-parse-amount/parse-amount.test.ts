import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { toBaseUnits, U64_MAX } from "./parse-amount.ts";
import type { Refusal } from "./parse-amount.ts";

function reads(text: string, decimals: number, amount: bigint) {
  assert.deepEqual(toBaseUnits(text, decimals), { ok: true, amount }, JSON.stringify(text));
}

function refuses(text: string, decimals: number, reason: Refusal) {
  assert.deepEqual(toBaseUnits(text, decimals), { ok: false, reason }, JSON.stringify(text));
}

describe("accepted amounts", () => {
  it("reads whole and decimal amounts", () => {
    reads("1", 9, 1_000_000_000n);
    reads("12.5", 6, 12_500_000n);
    reads("0.000000001", 9, 1n);
    reads("3.141592", 6, 3_141_592n);
  });

  it("accepts a point at either end", () => {
    reads(".5", 6, 500_000n);
    reads("7.", 6, 7_000_000n);
  });

  it("ignores surrounding spaces and leading zeros", () => {
    reads("  12.5\n", 6, 12_500_000n);
    reads("007.50", 2, 750n);
  });

  it("handles a token without decimals", () => {
    reads("42", 0, 42n);
    reads("42.", 0, 42n);
  });

  it("does not lose a unit to binary fractions", () => {
    reads("8.2", 6, 8_200_000n);
    reads("0.000249", 6, 249n);
    reads("1.005", 3, 1_005n);
    reads("0.29", 2, 29n);
  });

  it("keeps every digit beyond what a number can hold", () => {
    reads("9007199.254740993", 9, 9_007_199_254_740_993n);
    reads("123456789.123456789", 9, 123_456_789_123_456_789n);
  });

  it("accepts the largest u64", () => {
    reads("18446744073709.551615", 6, U64_MAX);
    reads("18446744073709551615", 0, U64_MAX);
  });
});

describe("refused amounts", () => {
  it("asks for an amount when the field is blank", () => {
    refuses("", 6, "empty");
    refuses("   ", 6, "empty");
  });

  it("accepts digits and one point only", () => {
    for (const text of [".", "-1", "+1", "1,5", "1.2.3", "1 000", "1_000", "abc"]) {
      refuses(text, 6, "format");
    }
  });

  it("refuses the other notations that BigInt or Number understand", () => {
    for (const text of ["1e6", "0x10", "0b11", "Infinity", "NaN", "١"]) {
      refuses(text, 6, "format");
    }
  });

  it("refuses more decimals than the token has, even zeros", () => {
    refuses("0.0000001", 6, "too-precise");
    refuses("1.5000000", 6, "too-precise");
    refuses("7.0", 0, "too-precise");
  });

  it("refuses zero however it is written", () => {
    refuses("0", 6, "zero");
    refuses(".0", 6, "zero");
    refuses("000.000000", 6, "zero");
  });

  it("refuses one unit more than a u64", () => {
    refuses("18446744073709.551616", 6, "too-large");
    refuses("99999999999999999999", 0, "too-large");
  });

  it("reports excess decimals before zero", () => {
    refuses("0.0000000", 6, "too-precise");
  });
});
