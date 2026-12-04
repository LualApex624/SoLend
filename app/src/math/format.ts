// Text in and out of base units. Everything truncates, so nothing is ever overstated.
import { U64_MAX, WAD } from "./fixed.ts";

export type ParsedAmount = { ok: true; amount: bigint } | { ok: false; message: string };

export function parseAmount(text: string, decimals: number): ParsedAmount {
  const trimmed = text.trim();
  if (trimmed === "") return fail("Enter an amount.");
  const match = /^(\d*)(?:\.(\d*))?$/.exec(trimmed);
  const whole = match?.[1] ?? "";
  const fraction = match?.[2] ?? "";
  if (!match || whole + fraction === "") return fail("Use digits and a decimal point only.");
  if (fraction.length > decimals) return fail(`This token has ${decimals} decimals.`);
  const amount = BigInt(whole + fraction.padEnd(decimals, "0"));
  if (amount === 0n) return fail("The amount must be greater than zero.");
  if (amount > U64_MAX) return fail("The amount is too large.");
  return { ok: true, amount };
}

function fail(message: string): ParsedAmount {
  return { ok: false, message };
}

function split(amount: bigint, decimals: number) {
  const digits = amount.toString().padStart(decimals + 1, "0");
  const cut = digits.length - decimals;
  return { whole: digits.slice(0, cut), fraction: digits.slice(cut) };
}

function group(whole: string): string {
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function formatAmount(amount: bigint, decimals: number, precision: number): string {
  const shown = Math.min(precision, decimals);
  const { whole, fraction } = split(amount, decimals);
  const text = shown === 0 ? group(whole) : `${group(whole)}.${fraction.slice(0, shown)}`;
  if (amount > 0n && /^[0.,]+$/.test(text)) return `<0.${"1".padStart(shown, "0")}`;
  return text;
}

/** Plain digits with no trailing zeros, safe to put back in an input. */
export function toInputValue(amount: bigint, decimals: number): string {
  const { whole, fraction } = split(amount, decimals);
  const useful = fraction.replace(/0+$/, "");
  return useful === "" ? whole : `${whole}.${useful}`;
}

export function formatUsd(value: bigint): string {
  return `$${formatAmount(value, 18, 2)}`;
}

export function formatPercent(ratio: bigint): string {
  return `${formatAmount(ratio * 100n, 18, 2)}%`;
}

export function formatBps(bps: number): string {
  return `${(bps / 100).toFixed(2)}%`;
}

export function formatHealth(health: bigint | null): string {
  if (health === null) return "No debt";
  if (health > 100n * WAD) return ">100";
  return formatAmount(health, 18, 2);
}
