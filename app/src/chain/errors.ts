// Turns whatever a wallet, the RPC node or a program throws into one actionable sentence.
import {
  isSolanaError,
  SOLANA_ERROR__FAILED_TO_SEND_TRANSACTION,
  SOLANA_ERROR__INSTRUCTION_ERROR__COMPUTATIONAL_BUDGET_EXCEEDED,
  SOLANA_ERROR__INSTRUCTION_ERROR__CUSTOM,
  type Signature,
} from "@solana/kit";

import { PROGRAM_ERRORS } from "../generated/errorMessages.ts";
import { AppError } from "../appError.ts";

const STALE_PRICE = 6028;
// The token program and the system program both answer 1 when an amount is missing.
const INSUFFICIENT_FUNDS = 1;
const MAX_DETAIL = 200;

const ADVICE: Readonly<Record<number, string>> = {
  [STALE_PRICE]: "The oracle authority has to publish a new one.",
};

export function explainError(error: unknown): string {
  if (error instanceof AppError) return error.message;
  const chain = causes(error);
  for (const cause of chain) {
    if (isSolanaError(cause, SOLANA_ERROR__INSTRUCTION_ERROR__CUSTOM)) {
      return explainCode(cause.context.code);
    }
    if (isSolanaError(cause, SOLANA_ERROR__INSTRUCTION_ERROR__COMPUTATIONAL_BUDGET_EXCEEDED)) {
      return "The transaction ran out of compute budget and changed nothing. Review it again.";
    }
  }
  const text = chain.map((cause) => (cause instanceof Error ? cause.message : String(cause)));
  const all = text.join(" ");
  if (/user rejected|rejected the request|request rejected/i.test(all)) {
    return "The wallet did not sign. Nothing was sent.";
  }
  if (/debit an account but found no record|insufficient funds for (fee|rent)/i.test(all)) {
    return "This wallet holds no SOL on this network to pay fees.";
  }
  if (/failed to fetch|fetch failed|econnrefused/i.test(all)) {
    return "The network node did not answer. Check the RPC address and try again.";
  }
  // Production builds replace library messages with a command meant for developers.
  const detail = (text.at(-1) ?? "unknown error").replace(/; Decode this error by running.*$/s, "");
  return `The request failed: ${detail.slice(0, MAX_DETAIL)}`;
}

/**
 * The signature of a transaction whose outcome is unknown: it was signed, then sending
 * or confirming it failed. Null when nothing was signed or a program refused it.
 */
export function unsettledSignature(error: unknown): Signature | null {
  if (!isSolanaError(error, SOLANA_ERROR__FAILED_TO_SEND_TRANSACTION)) return null;
  const refused = causes(error).some(
    (cause) =>
      isSolanaError(cause, SOLANA_ERROR__INSTRUCTION_ERROR__CUSTOM) ||
      isSolanaError(cause, SOLANA_ERROR__INSTRUCTION_ERROR__COMPUTATIONAL_BUDGET_EXCEEDED),
  );
  if (refused || error.context.preflightData) return null;
  const result = error.context.transactionPlanResult as { context?: { signature?: Signature } };
  return result.context?.signature ?? null;
}

function explainCode(code: number): string {
  const message = PROGRAM_ERRORS[code];
  if (message) {
    const advice = ADVICE[code];
    return advice ? `${message}. ${advice}` : `${message}.`;
  }
  if (code === INSUFFICIENT_FUNDS) {
    return "A balance is too small for this: check your tokens, and your SOL if it opens an account.";
  }
  return `A program refused the transaction with code ${code}.`;
}

/** The error followed by everything it wraps, outermost first. */
export function causes(error: unknown): unknown[] {
  const chain: unknown[] = [];
  let current = error;
  while (current !== undefined && current !== null && chain.length < 8) {
    chain.push(current);
    current = (current as { cause?: unknown }).cause;
  }
  return chain;
}
