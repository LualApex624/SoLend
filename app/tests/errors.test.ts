// Every failure the user can meet becomes a sentence that says what to do.
import {
  SOLANA_ERROR__INSTRUCTION_ERROR__COMPUTATIONAL_BUDGET_EXCEEDED,
  SOLANA_ERROR__INSTRUCTION_ERROR__CUSTOM,
  SolanaError,
} from "@solana/kit";
import { describe, expect, it } from "vitest";

import { AppError } from "../src/appError.ts";
import { explainError } from "../src/chain/errors.ts";

const programError = (code: number) =>
  new Error("Transaction failed", {
    cause: new SolanaError(SOLANA_ERROR__INSTRUCTION_ERROR__CUSTOM, { code, index: 0 }),
  });

describe("error explanation", () => {
  it("names a program rule, even when the error is wrapped", () => {
    // 6023 is ExceedsBorrowLimit in the program interface.
    expect(explainError(programError(6023))).toBe(
      "The debt would exceed what the collateral allows.",
    );
  });

  it("adds what to do about an old price", () => {
    expect(explainError(programError(6028))).toBe(
      "The price is too old. The oracle authority has to publish a new one.",
    );
  });

  it("recognises a token balance that is too small", () => {
    expect(explainError(programError(1))).toBe("Your token balance is too small for this amount.");
  });

  it("recognises a refused signature", () => {
    expect(explainError(new Error("User rejected the request."))).toBe(
      "The wallet did not sign. Nothing was sent.",
    );
  });

  it("says when the wallet cannot pay the network fee", () => {
    expect(explainError(new Error("Attempt to debit an account but found no record"))).toBe(
      "This wallet holds no SOL on this network to pay fees.",
    );
  });

  it("asks to try again when the compute budget runs out", () => {
    const error = new SolanaError(SOLANA_ERROR__INSTRUCTION_ERROR__COMPUTATIONAL_BUDGET_EXCEEDED, {
      index: 1,
    });

    expect(explainError(new Error("Transaction failed", { cause: error }))).toBe(
      "The transaction ran out of compute budget and changed nothing. Review it again.",
    );
  });

  it("drops the decoding instructions of a production build", () => {
    const error = new Error("Solana error #4615000; Decode this error by running `npx x`");

    expect(explainError(error)).toBe("The request failed: Solana error #4615000");
  });

  it("shows a message written by the app as it is", () => {
    expect(explainError(new AppError("The market account does not exist on this network."))).toBe(
      "The market account does not exist on this network.",
    );
  });

  it("keeps an unknown message short", () => {
    const message = explainError(new Error("x".repeat(900)));

    expect(message.startsWith("The request failed: xxx")).toBe(true);
    expect(message.length).toBeLessThan(260);
  });
});
