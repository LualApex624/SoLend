// Mirror of the checks in `programs/solend/src/oracle.rs`, run before asking for a signature.
import { BPS } from "./fixed.ts";

const MIN_EXPONENT = -18;
const MAX_EXPONENT = 12;

export interface OracleQuote {
  price: bigint;
  confidence: bigint;
  exponent: number;
  publishTime: bigint;
  fullyVerified: boolean;
}

export interface OracleRules {
  maxPriceAgeSecs: number;
  maxConfidenceBps: number;
}

export type QuoteStatus = "ok" | "unverified" | "stale" | "invalid" | "uncertain";

export function checkQuote(quote: OracleQuote, rules: OracleRules, now: bigint): QuoteStatus {
  if (!quote.fullyVerified) return "unverified";
  if (quote.publishTime + BigInt(rules.maxPriceAgeSecs) < now) return "stale";
  if (quote.price <= 0n || quote.exponent < MIN_EXPONENT || quote.exponent > MAX_EXPONENT) {
    return "invalid";
  }
  if (quote.confidence * BPS > quote.price * BigInt(rules.maxConfidenceBps)) return "uncertain";
  return "ok";
}
