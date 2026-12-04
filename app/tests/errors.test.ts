// Every failure the user can meet becomes a sentence that says what to do.
import {
  createFailedToSendTransactionError,
  failedSingleTransactionPlanResult,
  SOLANA_ERROR__INSTRUCTION_ERROR__COMPUTATIONAL_BUDGET_EXCEEDED,
  SOLANA_ERROR__INSTRUCTION_ERROR__CUSTOM,
  SOLANA_ERROR__JSON_RPC__SERVER_ERROR_SEND_TRANSACTION_PREFLIGHT_FAILURE,
  SolanaError,
  type Signature,
  type TransactionMessage,
  type TransactionMessageWithFeePayer,
} from "@solana/kit";
import { describe, expect, it } from "vitest";

import { AppError } from "../src/appError.ts";
import { explainError, unsettledSignature } from "../src/chain/errors.ts";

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

  // The token program and the system program both use code 1 for a missing amount.
  it("recognises a balance that is too small, whether in tokens or in SOL", () => {
    expect(explainError(programError(1))).toBe(
      "A balance is too small for this: check your tokens, and your SOL if it opens an account.",
    );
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

describe("a send that ends in an error", () => {
  const signature = "5".repeat(88) as Signature;
  const message = { instructions: [] } as unknown as TransactionMessage &
    TransactionMessageWithFeePayer;
  const failure = (cause: Error, context: { signature?: Signature }) =>
    createFailedToSendTransactionError(failedSingleTransactionPlanResult(message, cause, context));

  it("keeps the signature of a transaction that may still land", () => {
    const error = failure(new Error("block height exceeded"), { signature });

    expect(unsettledSignature(error)).toBe(signature);
  });

  it("has nothing to follow when nothing was signed", () => {
    expect(unsettledSignature(failure(new Error("User rejected the request."), {}))).toBeNull();
    expect(unsettledSignature(new Error("block height exceeded"))).toBeNull();
  });

  it("has nothing to follow when the node refused it before sending", () => {
    const preflight = new SolanaError(
      SOLANA_ERROR__JSON_RPC__SERVER_ERROR_SEND_TRANSACTION_PREFLIGHT_FAILURE,
      { accounts: null, logs: [], returnData: null, unitsConsumed: 0 } as never,
    );

    expect(unsettledSignature(failure(preflight, { signature }))).toBeNull();
  });

  it("has nothing to follow when the program refused the transaction", () => {
    const refusal = new SolanaError(SOLANA_ERROR__INSTRUCTION_ERROR__CUSTOM, {
      code: 6023,
      index: 0,
    });

    expect(unsettledSignature(failure(refusal, { signature }))).toBeNull();
  });
});
