// Reads the files written by the risk engine, see `contracts/*.schema.json`.

import { AppError } from "../appError.ts";

const GRADES = ["low", "medium", "high", "extreme"] as const;
const SOURCES = ["synthetic", "historical"] as const;

export type RiskGrade = (typeof GRADES)[number];

export interface DataSource {
  kind: (typeof SOURCES)[number];
  description: string;
}

export interface RiskReport {
  generatedAt: string;
  dataSource: DataSource;
  window: { start: string; end: string; observations: number };
  assets: {
    symbol: string;
    annualizedVolatility: number;
    maxDrawdown: number;
    riskScore: number;
    riskGrade: RiskGrade;
  }[];
  stressTests: {
    scenario: string;
    liquidatablePositions: number;
    debtAtRiskUsd: number;
    badDebtUsd: number;
  }[];
}

export interface Proposals {
  generatedAt: string;
  dataSource: DataSource;
  proposals: {
    symbol: string;
    rationale: string;
    ltvBps: number;
    liquidationThresholdBps: number;
    liquidationBonusBps: number;
  }[];
}

type Fields = Record<string, unknown>;

export function parseRiskReport(input: unknown): RiskReport {
  const root = header(input, "risk report");
  const window = object(root.window, "risk report");
  return {
    ...common(root, "risk report"),
    window: {
      start: text(window.start),
      end: text(window.end),
      observations: number(window.observations),
    },
    assets: list(root.assets).map((entry) => ({
      symbol: text(entry.symbol),
      annualizedVolatility: number(entry.annualizedVolatility),
      maxDrawdown: number(entry.maxDrawdown),
      riskScore: number(entry.riskScore),
      riskGrade: oneOf(entry.riskGrade, GRADES),
    })),
    stressTests: list(root.stressTests).map((entry) => ({
      scenario: text(entry.scenario),
      liquidatablePositions: number(entry.liquidatablePositions),
      debtAtRiskUsd: number(entry.debtAtRiskUsd),
      badDebtUsd: number(entry.badDebtUsd),
    })),
  };
}

export function parseProposals(input: unknown): Proposals {
  const root = header(input, "risk report proposal");
  return {
    ...common(root, "risk report proposal"),
    proposals: list(root.proposals).map((entry) => ({
      symbol: text(entry.symbol),
      rationale: text(entry.rationale),
      ltvBps: number(entry.ltvBps),
      liquidationThresholdBps: number(entry.liquidationThresholdBps),
      liquidationBonusBps: number(entry.liquidationBonusBps),
    })),
  };
}

function invalid(label = "risk report"): never {
  throw new AppError(`This is not a valid ${label} file.`);
}

function object(value: unknown, label?: string): Fields {
  if (typeof value !== "object" || value === null) invalid(label);
  return value as Fields;
}

function header(input: unknown, label: string): Fields {
  const root = object(input, label);
  if (root.version !== 1) invalid(label);
  return root;
}

function common(root: Fields, label: string) {
  const source = object(root.dataSource, label);
  return {
    generatedAt: text(root.generatedAt),
    dataSource: { kind: oneOf(source.kind, SOURCES), description: text(source.description) },
  };
}

function list(value: unknown): Fields[] {
  if (!Array.isArray(value)) invalid();
  return value.map((entry) => object(entry));
}

function text(value: unknown): string {
  if (typeof value !== "string") invalid();
  return value;
}

function number(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) invalid();
  return value;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T {
  if (!allowed.includes(value as T)) invalid();
  return value as T;
}
