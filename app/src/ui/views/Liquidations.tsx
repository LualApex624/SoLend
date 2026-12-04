import { useState, type FormEvent } from "react";

import { liquidateInstructions } from "../../chain/actions.ts";
import { explainError } from "../../chain/errors.ts";
import type { BorrowRecord } from "../../chain/positions.ts";
import { minimumDebt } from "../../math/debt.ts";
import { formatBps, formatHealth, parseAmount, toInputValue } from "../../math/format.ts";
import { checkLiquidation, describeAmount } from "../../math/intents.ts";
import { largestOffer, quoteLiquidation } from "../../math/liquidation.ts";
import type { PositionAssessment, PositionStatus } from "../../math/position.ts";
import { assess, findPool, poolFigures, priceBlock, shortAddress, tokenOf } from "../model.ts";
import { Button, Facts, Notice, PageHeading, SelectField } from "../primitives.tsx";
import { useBorrowRecords } from "../records.ts";
import { useApp, useSession } from "../state.ts";
import { TransactionForm } from "../TransactionForm.tsx";
import { AppError } from "../../appError.ts";

/** Interest assumed to accrue between a quote and its execution. */
const QUOTE_MARGIN = 30n;

const SHORT_STATUS: Record<PositionStatus, string> = {
  "no-debt": "No debt",
  healthy: "Healthy",
  "over-limit": "Over limit",
  liquidatable: "Liquidatable",
};

export function LiquidationsView() {
  const { market, deployment } = useApp();
  const records = useBorrowRecords();
  const [selected, setSelected] = useState<string>();

  const positions = (records.data ?? [])
    .filter((record) => record.scaledDebt > 0n)
    .map((record) => ({ record, view: assess(market, record) }))
    .sort((a, b) => compareHealth(a.view, b.view));
  const current = positions.find((entry) => entry.record.address === selected) ?? positions[0];

  return (
    <>
      <PageHeading title="Liquidations">
        When a health factor drops below 1, anyone may repay part of that debt and receive the
        borrower’s collateral with a bonus. The weakest positions come first.
      </PageHeading>

      {records.error && (
        <Notice tone="danger" role="alert">
          The positions could not be listed. {explainError(records.error)}
        </Notice>
      )}
      {records.isLoading && <p role="status" className="text-muted">Reading positions…</p>}
      {records.data && positions.length === 0 && (
        <p className="text-muted">Nobody owes anything in this market yet.</p>
      )}

      {current && (
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
          <div className="min-w-0 overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="border-b border-line text-left text-muted">
                  <th scope="col" className="py-2 pr-4 font-medium">Borrower</th>
                  <th scope="col" className="hidden py-2 pr-4 text-right font-medium md:table-cell">Collateral</th>
                  <th scope="col" className="py-2 pr-4 text-right font-medium">Debt</th>
                  <th scope="col" className="py-2 pr-4 text-right font-medium">Health</th>
                  <th scope="col" className="py-2 text-right font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line border-b border-line">
                {positions.map(({ record, view }) => {
                  const collateral = tokenOf(findPool(market, record.collateralPool));
                  const debt = tokenOf(findPool(market, record.debtPool));
                  const active = record.address === current.record.address;
                  return (
                    <tr key={record.address} className={active ? "bg-surface" : undefined}>
                      <th scope="row" className="text-left font-medium">
                        <button
                          type="button"
                          aria-pressed={active}
                          onClick={() => setSelected(record.address)}
                          className="flex min-h-14 w-full flex-col justify-center rounded-lg px-2 text-left transition-colors duration-150 ease-settle hover:bg-surface"
                        >
                          <span>{shortAddress(record.owner)}</span>
                          <span className="text-xs font-normal text-muted">
                            {collateral.symbol} collateral
                          </span>
                        </button>
                      </th>
                      <td className="hidden pr-4 text-right md:table-cell">
                        {describeAmount(record.collateralAmount, collateral)}
                      </td>
                      <td className="pr-4 text-right">{view ? describeAmount(view.debt, debt) : "No price"}</td>
                      <td className="pr-4 text-right">{view ? formatHealth(view.healthFactor) : "Unknown"}</td>
                      <td className={`pr-2 text-right ${view?.status === "liquidatable" ? "font-medium text-danger" : "text-muted"}`}>
                        {view ? SHORT_STATUS[view.status] : "Unknown"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Liquidate key={current.record.address} record={current.record} />
        </div>
      )}

      {deployment.faucetUrl && <TestPrice faucetUrl={deployment.faucetUrl} />}
    </>
  );
}

function Liquidate({ record }: { record: BorrowRecord }) {
  const { market, holdings } = useApp();
  const { signer } = useSession();
  const collateral = findPool(market, record.collateralPool);
  const debt = findPool(market, record.debtPool);
  const collateralToken = tokenOf(collateral);
  const debtToken = tokenOf(debt);
  const wallet = holdings?.pools.find((entry) => entry.pool === debt.address)?.walletBalance ?? 0n;
  const view = assess(market, record, QUOTE_MARGIN);

  const terms =
    view && collateral.asset && debt.asset
      ? {
          debt: view.debt,
          debtAsset: debt.asset,
          collateral: record.collateralAmount,
          collateralAsset: collateral.asset,
          thresholdBps: collateral.data.risk.liquidationThresholdBps,
          bonusBps: collateral.data.risk.liquidationBonusBps,
          minBorrow: minimumDebt(record.agreedMinBorrow, poolFigures(debt, market.now).state.risk.minBorrow),
        }
      : null;
  const largest = terms ? largestOffer(terms) : null;
  const most = largest?.quote.status === "ready" ? largest.quote.repay : null;
  const own = signer?.address === record.owner;

  return (
    <section aria-labelledby="liquidate-title" className="flex flex-col gap-4">
      <h2 id="liquidate-title" className="text-xl font-semibold">
        Position of {shortAddress(record.owner)}
      </h2>
      <Facts
        rows={[
          ["Health factor", view ? formatHealth(view.healthFactor) : "Unknown"],
          ["Collateral held", describeAmount(record.collateralAmount, collateralToken)],
          ["Debt", view ? describeAmount(view.debt, debtToken) : "Unknown"],
          ["Most you can repay now", most === null ? "Nothing" : describeAmount(most, debtToken)],
          ["Bonus", formatBps(collateral.data.risk.liquidationBonusBps)],
          [`${debtToken.symbol} in your wallet`, signer ? describeAmount(wallet, debtToken) : "Not connected"],
        ]}
      />
      <TransactionForm
        label="Repay up to"
        symbol={debtToken.symbol}
        max={most === null ? undefined : toInputValue(most, debtToken.decimals)}
        blocked={
          priceBlock(collateral, debt) ??
          (view?.status !== "liquidatable"
            ? "This position is healthy, so it cannot be liquidated."
            : own
              ? "This is your own position. Repay it from the Borrow page."
              : null)
        }
        submitLabel="Review liquidation"
        preview={(text) => {
          const parsed = parseAmount(text, debtToken.decimals);
          if (!parsed.ok) return parsed;
          if (!terms || !largest) return { ok: false, message: "A price is unavailable." };
          // Asking for at least the maximum means "the maximum", whatever interest adds.
          const maxRepay = most !== null && parsed.amount >= most ? largest.maxRepay : parsed.amount;
          const planned = quoteLiquidation({ ...terms, maxRepay });
          const check = checkLiquidation({ quote: planned, token: debtToken, wallet });
          if (!check.ok) return check;
          const rows: [string, string][] = [
            ["You repay about", describeAmount(check.repay, debtToken)],
            ["You receive about", describeAmount(check.seize, collateralToken)],
            ["Protection", `Fails below ${describeAmount(check.minCollateralOut, collateralToken)}`],
          ];
          if (planned.status === "ready" && planned.badDebt > 0n) {
            rows.push(["Debt left without collateral", describeAmount(planned.badDebt, debtToken)]);
          }
          return {
            ok: true,
            statement: `Repay part of another borrower’s ${debtToken.symbol} debt in exchange for ${collateralToken.symbol}.`,
            rows,
            build: () =>
              liquidateInstructions({
                liquidator: signer!,
                market,
                collateral,
                debt,
                position: record,
                maxRepay,
                minCollateralOut: check.minCollateralOut,
              }),
          };
        }}
      />
    </section>
  );
}

function TestPrice({ faucetUrl }: { faucetUrl: string }) {
  const { market, refresh } = useApp();
  const [symbol, setSymbol] = useState(market.pools[0]!.config.symbol);
  const [usd, setUsd] = useState("");
  const [phase, setPhase] = useState<{ busy: boolean; message?: string; failed?: boolean }>({ busy: false });

  async function publish(event: FormEvent) {
    event.preventDefault();
    const price = Number(usd);
    if (!Number.isFinite(price) || price <= 0) {
      setPhase({ busy: false, failed: true, message: "Enter a price above zero." });
      return;
    }
    setPhase({ busy: true });
    try {
      const response = await fetch(`${faucetUrl}/price`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ symbol, usd: price }),
      });
      if (!response.ok) throw new AppError(await response.text());
      await refresh();
      setPhase({ busy: false, message: `${symbol} is now priced at $${price}.` });
    } catch (error) {
      setPhase({ busy: false, failed: true, message: explainError(error) });
    }
  }

  return (
    <section aria-labelledby="price-title" className="flex flex-col gap-4 border-t border-line pt-8">
      <div className="flex flex-col gap-1">
        <h2 id="price-title" className="text-xl font-semibold">
          Move a test price
        </h2>
        <p className="max-w-[64ch] text-sm text-muted">
          This tool exists on your local network only. Lower a collateral price to watch positions
          become open to liquidation.
        </p>
      </div>
      <form onSubmit={publish} noValidate className="flex flex-wrap items-end gap-4">
        <SelectField
          label="Asset"
          value={symbol}
          options={market.pools.map((pool) => ({ value: pool.config.symbol, label: pool.config.symbol }))}
          onChange={setSymbol}
        />
        <label className="flex flex-col gap-2 text-sm font-medium">
          New price in US dollars
          <input
            name="price"
            inputMode="decimal"
            autoComplete="off"
            placeholder="78"
            value={usd}
            onChange={(event) => setUsd(event.target.value)}
            className="h-10 w-48 rounded-lg border border-line-strong bg-canvas px-3 text-sm font-normal tabular-nums placeholder:text-muted"
          />
        </label>
        <Button type="submit" disabled={phase.busy}>
          {phase.busy ? "Publishing…" : "Publish test price"}
        </Button>
      </form>
      <p role={phase.failed ? "alert" : "status"} className={`text-sm ${phase.failed ? "text-danger" : "text-muted"}`}>
        {phase.message}
      </p>
    </section>
  );
}

/** Lowest health first, positions without a readable price last. */
function compareHealth(a: PositionAssessment | null, b: PositionAssessment | null): number {
  const x = a?.healthFactor ?? null;
  const y = b?.healthFactor ?? null;
  if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
  return x < y ? -1 : x > y ? 1 : 0;
}
