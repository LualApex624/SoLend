import type { ReactNode } from "react";
import useSWR from "swr";

import { explainError } from "../../chain/errors.ts";
import type { MarketPool } from "../../chain/market.ts";
import { exposureAtDrops, type ExposedPosition } from "../../math/exposure.ts";
import { formatBps, formatUsd } from "../../math/format.ts";
import { value } from "../../math/health.ts";
import { parseProposals, parseRiskReport, type Proposals, type RiskReport } from "../../risk/report.ts";
import { ExposureBars } from "../charts/ExposureBars.tsx";
import { assess, findPool } from "../model.ts";
import { Notice, PageHeading } from "../primitives.tsx";
import { useBorrowRecords } from "../records.ts";
import { useApp } from "../state.ts";
import { AppError } from "../../appError.ts";

const DROPS = [10, 20, 30, 40, 50];
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const readableDay = (iso: string) => {
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? iso : day.format(date);
};
const percent = (fraction: number) => `${(fraction * 100).toFixed(1)}%`;

async function loadReports() {
  const read = async (name: string) => {
    const response = await fetch(`/risk/${name}.json`, { cache: "no-store" });
    if (!response.ok || !response.headers.get("content-type")?.includes("json")) {
      throw new AppError(`The file /risk/${name}.json was not found.`);
    }
    return response.json() as Promise<unknown>;
  };
  const [report, proposals] = await Promise.all([read("risk-report"), read("risk-proposal")]);
  return { report: parseRiskReport(report), proposals: parseProposals(proposals) };
}

export function RiskView() {
  const reports = useSWR("risk-reports", loadReports, { revalidateOnFocus: false });
  return (
    <>
      <PageHeading title="Risk">
        What a price fall would do to the positions open now, and what the risk engine measured and
        proposes.
      </PageHeading>
      <LiveExposure />
      {reports.error && (
        <Notice tone="warn" role="status">
          No risk report to show. {explainError(reports.error)}
        </Notice>
      )}
      {reports.isLoading && <p role="status" className="text-muted">Reading the risk report…</p>}
      {reports.data && (
        <>
          <Provenance report={reports.data.report} />
          <Indicators report={reports.data.report} />
          <ParameterReview proposals={reports.data.proposals} />
          <StressTests report={reports.data.report} />
        </>
      )}
    </>
  );
}

function LiveExposure() {
  const { market } = useApp();
  const records = useBorrowRecords();

  const positions = (records.data ?? []).flatMap((record): ExposedPosition[] => {
    const collateral = findPool(market, record.collateralPool);
    const debt = findPool(market, record.debtPool);
    const view = assess(market, record);
    if (!view || view.debt === 0n) return [];
    return [
      {
        collateral: record.collateralAmount,
        collateralAsset: collateral.asset!,
        thresholdBps: collateral.data.risk.liquidationThresholdBps,
        debt: view.debt,
        debtAsset: debt.asset!,
      },
    ];
  });
  const total = positions.reduce(
    (sum, { debt, debtAsset }) => sum + value(debt, debtAsset.price.mid, debtAsset.decimals, "up"),
    0n,
  );

  return (
    <Section
      id="exposure"
      title="If collateral prices fell now"
      note={`Computed in your browser from the open positions, ${formatUsd(total)} of debt in all. Every collateral price falls together while debt prices stay where they are.`}
    >
      {records.error ? (
        <Notice tone="danger" role="alert">
          The positions could not be listed. {explainError(records.error)}
        </Notice>
      ) : records.isLoading ? (
        <p role="status" className="text-muted">Reading positions…</p>
      ) : positions.length === 0 ? (
        <p className="text-muted">There is no debt in this market yet.</p>
      ) : (
        <ExposureBars steps={exposureAtDrops(positions, DROPS)} totalDebt={total} />
      )}
    </Section>
  );
}

function Provenance({ report }: { report: RiskReport }) {
  const synthetic = report.dataSource.kind === "synthetic";
  return (
    <Notice tone={synthetic ? "warn" : "info"}>
      <p className="font-medium">
        {synthetic ? "The figures below come from synthetic data." : "The figures below come from historical data."}
      </p>
      <p>
        {report.dataSource.description} {report.window.observations} daily prices from{" "}
        {readableDay(report.window.start)} to {readableDay(report.window.end)}.
      </p>
    </Notice>
  );
}

function Indicators({ report }: { report: RiskReport }) {
  return (
    <Section id="indicators" title="Asset indicators" note="The score runs from 0 to 100, higher meaning riskier.">
      <Table head={["Asset", "Annualized volatility", "Maximum drawdown", "Risk score", "Grade"]}>
        {report.assets.map((asset) => (
          <tr key={asset.symbol}>
            <RowHead>{asset.symbol}</RowHead>
            <Cell>{percent(asset.annualizedVolatility)}</Cell>
            <Cell>{percent(asset.maxDrawdown)}</Cell>
            <Cell>{asset.riskScore.toFixed(1)}</Cell>
            <Cell>{asset.riskGrade}</Cell>
          </tr>
        ))}
      </Table>
    </Section>
  );
}

function ParameterReview({ proposals }: { proposals: Proposals }) {
  const { market } = useApp();
  const matched = proposals.proposals.flatMap((proposal) => {
    const pool = market.pools.find((entry) => entry.config.riskSymbol === proposal.symbol);
    return pool ? [{ proposal, pool }] : [];
  });
  return (
    <Section
      id="parameters"
      title="Parameters on chain and proposed"
      note="A proposal changes nothing. Only the market admin can apply one, with a signed transaction."
    >
      {matched.length === 0 && <p className="text-muted">No proposal matches a pool of this market.</p>}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        {matched.map(({ proposal, pool }) => (
          <div key={pool.address} className="flex min-w-0 flex-col gap-2">
            <h3 className="font-semibold">{pool.config.symbol}</h3>
            <p className="text-sm text-muted">{proposal.rationale}</p>
            <Table head={["Parameter", "On chain", "Proposed"]}>
              {parameterRows(pool, proposal).map(([name, now, next]) => (
                <tr key={name}>
                  <RowHead>{name}</RowHead>
                  <Cell>{formatBps(now)}</Cell>
                  <Cell>
                    <span className={now === next ? "text-muted" : "font-medium"}>{formatBps(next)}</span>
                  </Cell>
                </tr>
              ))}
            </Table>
          </div>
        ))}
      </div>
    </Section>
  );
}

function parameterRows(pool: MarketPool, proposal: Proposals["proposals"][number]): [string, number, number][] {
  const { risk } = pool.data;
  return [
    ["Max loan to value", risk.ltvBps, proposal.ltvBps],
    ["Liquidation threshold", risk.liquidationThresholdBps, proposal.liquidationThresholdBps],
    ["Liquidation bonus", risk.liquidationBonusBps, proposal.liquidationBonusBps],
  ];
}

function StressTests({ report }: { report: RiskReport }) {
  return (
    <Section
      id="stress"
      title="Stress tests of the sample portfolio"
      note="These scenarios run on the example positions shipped with the engine, not on this market. Bad debt is what would stay unpaid once all collateral is sold."
    >
      <Table head={["Scenario", "Liquidatable positions", "Debt at risk", "Bad debt"]}>
        {report.stressTests.map((test) => (
          <tr key={test.scenario}>
            <RowHead>{test.scenario}</RowHead>
            <Cell>{test.liquidatablePositions}</Cell>
            <Cell>{dollars.format(test.debtAtRiskUsd)}</Cell>
            <Cell>{dollars.format(test.badDebtUsd)}</Cell>
          </tr>
        ))}
      </Table>
    </Section>
  );
}

function Section({ id, title, note, children }: { id: string; title: string; note: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-4 border-t border-line pt-8">
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-title`} className="text-xl font-semibold">
          {title}
        </h2>
        <p className="max-w-[64ch] text-sm text-muted">{note}</p>
      </div>
      {children}
    </section>
  );
}

function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr className="border-b border-line text-muted">
            {head.map((label, index) => (
              <th key={label} scope="col" className={`py-2 font-medium ${index === 0 ? "pr-4 text-left" : "pl-4 text-right"}`}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line border-b border-line">{children}</tbody>
      </table>
    </div>
  );
}

function RowHead({ children }: { children: ReactNode }) {
  return <th scope="row" className="py-3 pr-4 text-left font-medium">{children}</th>;
}

function Cell({ children }: { children: ReactNode }) {
  return <td className="py-3 pl-4 text-right">{children}</td>;
}
