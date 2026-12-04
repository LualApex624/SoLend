import { useState } from "react";

import {
  borrowInstructions,
  depositCollateralInstructions,
  repayInstructions,
  withdrawCollateralInstructions,
} from "../../chain/actions.ts";
import type { MarketPool } from "../../chain/market.ts";
import { borrowPairs, type BorrowRecord } from "../../chain/positions.ts";
import { debtAmount, minimumDebt, repayment, scaledDebt } from "../../math/debt.ts";
import { formatBps, formatHealth, formatPercent, formatUsd, toInputValue } from "../../math/format.ts";
import {
  checkAddCollateral,
  checkBorrow,
  checkRemoveCollateral,
  checkRepay,
  describeAmount,
} from "../../math/intents.ts";
import type { PositionAssessment } from "../../math/position.ts";
import { PriceRuler } from "../charts/PriceRuler.tsx";
import { assess, findPool, poolFigures, priceBlock, SIGNING_MARGIN, tokenOf } from "../model.ts";
import { Choices, Facts, Notice, PageHeading, SelectField } from "../primitives.tsx";
import { useApp, useSession } from "../state.ts";
import { PositionHealth } from "../PositionHealth.tsx";
import { TransactionForm } from "../TransactionForm.tsx";

export function BorrowView() {
  const { market, holdings } = useApp();
  const { signer } = useSession();
  const pairs = borrowPairs(market.pools);
  const [chosen, setChosen] = useState<{ collateral: string; debt: string }>();

  const open = holdings?.borrows.filter((record) => record.exists) ?? [];
  const fallback = open[0]
    ? { collateral: open[0].collateralPool, debt: open[0].debtPool }
    : defaultPair(pairs);
  if (!fallback) {
    return (
      <>
        <PageHeading title="Borrow">This market does not accept any asset as collateral.</PageHeading>
      </>
    );
  }
  // Keep showing the same pair once it is known, even if its position closes.
  if (!chosen && holdings) setChosen(fallback);
  const selection = chosen ?? fallback;
  const collateral = findPool(market, selection.collateral);
  const debt = findPool(market, selection.debt);
  const record = holdings?.borrows.find(
    (entry) => entry.collateralPool === collateral.address && entry.debtPool === debt.address,
  );

  const collaterals = unique(pairs.map(([pool]) => pool));
  const debts = pairs.filter(([pool]) => pool.address === collateral.address).map(([, pool]) => pool);

  return (
    <>
      <PageHeading title="Borrow">
        Lock one asset as collateral and borrow another against it. Each pair of assets is a separate
        position, so a loss on one never reaches another.
      </PageHeading>

      <div className="grid grid-cols-1 gap-4 sm:max-w-md sm:grid-cols-2">
        <SelectField
          label="Collateral"
          value={collateral.address}
          options={collaterals.map(toOption)}
          onChange={(next) => {
            const allowed = pairs.filter(([pool]) => pool.address === next).map(([, pool]) => pool);
            const keep = allowed.find((pool) => pool.address === debt.address) ?? allowed[0]!;
            setChosen({ collateral: next, debt: keep.address });
          }}
        />
        <SelectField
          label="Asset to borrow"
          value={debt.address}
          options={debts.map(toOption)}
          onChange={(next) => setChosen({ collateral: collateral.address, debt: next })}
        />
      </div>

      {open.length > 0 && (
        <OpenPositions
          records={open}
          selected={record?.address}
          onSelect={(entry) => setChosen({ collateral: entry.collateralPool, debt: entry.debtPool })}
        />
      )}

      {record ? (
        <Position key={record.address} record={record} collateral={collateral} debt={debt} />
      ) : (
        <Notice role="status">
          {signer ? "Reading your positions…" : "Connect a wallet to open a position or see yours."}
        </Notice>
      )}
    </>
  );
}

function OpenPositions({
  records,
  selected,
  onSelect,
}: {
  records: BorrowRecord[];
  selected: string | undefined;
  onSelect: (record: BorrowRecord) => void;
}) {
  const { market } = useApp();
  return (
    <section aria-labelledby="open-title" className="flex flex-col gap-2">
      <h2 id="open-title" className="text-xl font-semibold">
        Your open positions
      </h2>
      <ul className="divide-y divide-line border-y border-line">
        {records.map((record) => {
          const collateral = tokenOf(findPool(market, record.collateralPool));
          const debt = tokenOf(findPool(market, record.debtPool));
          const view = assess(market, record);
          return (
            <li key={record.address}>
              <button
                type="button"
                aria-pressed={record.address === selected}
                onClick={() => onSelect(record)}
                className="flex min-h-14 w-full flex-wrap items-center justify-between gap-x-6 gap-y-1 rounded-lg px-2 py-2 text-left text-sm tabular-nums transition-colors duration-150 ease-settle hover:bg-surface aria-pressed:bg-surface"
              >
                <span className="font-medium">
                  {collateral.symbol} collateral, {debt.symbol} debt
                </span>
                <span className="text-muted">
                  {record.scaledDebt === 0n
                    ? `${describeAmount(record.collateralAmount, collateral)} locked, nothing borrowed`
                    : view
                      ? `Owes ${describeAmount(view.debt, debt)}, health factor ${formatHealth(view.healthFactor)}`
                      : "Price unavailable"}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

type Mode = "add" | "borrow" | "repay" | "remove";

function Position({
  record,
  collateral,
  debt,
}: {
  record: BorrowRecord;
  collateral: MarketPool;
  debt: MarketPool;
}) {
  const { market, holdings } = useApp();
  const { signer } = useSession();
  const [mode, setMode] = useState<Mode>(record.exists && record.scaledDebt > 0n ? "repay" : "add");
  const collateralToken = tokenOf(collateral);
  const debtToken = tokenOf(debt);
  const walletOf = (pool: MarketPool) =>
    holdings?.pools.find((entry) => entry.pool === pool.address)?.walletBalance ?? 0n;

  const view = assess(market, record);
  // Limits are computed slightly ahead, because interest runs until the signature lands.
  const limits = assess(market, record, SIGNING_MARGIN);
  const accrued = poolFigures(debt, market.now + SIGNING_MARGIN).state;
  const owed = debtAmount(record.scaledDebt, accrued.borrowIndex);
  const owedNow = debtAmount(record.scaledDebt, poolFigures(debt, market.now).state.borrowIndex);
  const owes = record.scaledDebt > 0n;
  const free = owes ? (limits?.withdrawableCollateral ?? 0n) : record.collateralAmount;

  /** What the position would look like after a change, for the review panel. */
  const after = (change: Partial<BorrowRecord>) =>
    outcomeRows(assess(market, { ...record, ...change }, SIGNING_MARGIN), collateralToken.symbol);
  const common = { collateral, debt, position: record };

  return (
    <section aria-labelledby="position-title" className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
      <div className="flex flex-col gap-8">
        <h2 id="position-title" className="text-xl font-semibold">
          {collateralToken.symbol} collateral, {debtToken.symbol} debt
        </h2>
        {view ? (
          <PositionHealth view={view} />
        ) : (
          <Notice tone="warn">A price is unavailable, so the health of this position is unknown.</Notice>
        )}
        {view && collateral.asset && (
          <PriceRuler symbol={collateralToken.symbol} current={collateral.asset.price.mid} view={view} />
        )}
        <Facts
          rows={[
            ["Collateral", describeAmount(record.collateralAmount, collateralToken)],
            ["Debt", describeAmount(view?.debt ?? owed, debtToken)],
            ["Borrow limit", limits ? describeAmount(limits.borrowLimit, debtToken) : "No price"],
            ["Available to borrow", limits ? describeAmount(limits.availableToBorrow, debtToken) : "No price"],
            ["Collateral you can withdraw", describeAmount(free, collateralToken)],
            ["Borrow rate", formatPercent(poolFigures(debt, market.now).borrow)],
            ["Max loan to value", formatBps(collateral.data.risk.ltvBps)],
            ["Liquidation threshold", formatBps(collateral.data.risk.liquidationThresholdBps)],
          ]}
        />
      </div>

      <div className="flex flex-col gap-4">
        <Choices
          legend="Action"
          value={mode}
          onChange={setMode}
          options={[
            { value: "add", label: "Add collateral" },
            { value: "borrow", label: "Borrow" },
            { value: "repay", label: "Repay" },
            { value: "remove", label: "Withdraw collateral" },
          ]}
        />
        <Facts
          rows={[
            [`${collateralToken.symbol} in your wallet`, describeAmount(walletOf(collateral), collateralToken)],
            [`${debtToken.symbol} in your wallet`, describeAmount(walletOf(debt), debtToken)],
          ]}
        />

        {mode === "add" && (
          <TransactionForm
            key="add"
            label="Collateral to add"
            symbol={collateralToken.symbol}
            max={toInputValue(walletOf(collateral), collateralToken.decimals)}
            submitLabel="Review collateral"
            preview={(text) => {
              const check = checkAddCollateral({
                pool: collateral.data,
                token: collateralToken,
                wallet: walletOf(collateral),
                text,
              });
              if (!check.ok) return check;
              return {
                ok: true,
                statement: `Lock ${describeAmount(check.amount, collateralToken)} as collateral.`,
                rows: after({ collateralAmount: record.collateralAmount + check.amount }),
                build: () => depositCollateralInstructions({ owner: signer!, ...common, amount: check.amount }),
              };
            }}
          />
        )}

        {mode === "borrow" && (
          <TransactionForm
            key="borrow"
            label="Amount to borrow"
            symbol={debtToken.symbol}
            max={limits ? toInputValue(limits.availableToBorrow, debtToken.decimals) : undefined}
            hint="Max uses the whole limit, which leaves little room before liquidation."
            blocked={
              priceBlock(collateral, debt) ??
              (record.collateralAmount === 0n ? "Add collateral to this position first." : null)
            }
            submitLabel="Review borrow"
            preview={(text) => {
              if (!limits) return { ok: false, message: "A price is unavailable." };
              const check = checkBorrow({ view: limits, pool: accrued, token: debtToken, text });
              if (!check.ok) return check;
              return {
                ok: true,
                statement: `Borrow ${describeAmount(check.amount, debtToken)} against your ${collateralToken.symbol}.`,
                rows: after({ scaledDebt: record.scaledDebt + scaledDebt(check.amount, accrued.borrowIndex) }),
                build: () =>
                  borrowInstructions({ owner: signer!, market, ...common, amount: check.amount }),
              };
            }}
          />
        )}

        {mode === "repay" && (
          <TransactionForm
            key="repay"
            label="Amount to repay"
            symbol={debtToken.symbol}
            max={toInputValue(owed < walletOf(debt) ? owed : walletOf(debt), debtToken.decimals)}
            blocked={owes ? null : "This position has no debt."}
            submitLabel="Review repayment"
            preview={(text) => {
              const check = checkRepay({
                debt: owed,
                debtNow: owedNow,
                minBorrow: minimumDebt(record.agreedMinBorrow, accrued.risk.minBorrow),
                token: debtToken,
                wallet: walletOf(debt),
                text,
              });
              if (!check.ok) return check;
              const paid = repayment(record.scaledDebt, check.amount, accrued.borrowIndex);
              return {
                ok: true,
                statement: check.clears
                  ? `Repay the whole debt, about ${describeAmount(paid.amount, debtToken)}.`
                  : `Repay ${describeAmount(paid.amount, debtToken)} of this debt.`,
                rows: after({ scaledDebt: record.scaledDebt - paid.scaledReduction }),
                build: () =>
                  repayInstructions({ payer: signer!, debt, position: record, amount: check.amount }),
              };
            }}
          />
        )}

        {mode === "remove" && (
          <TransactionForm
            key="remove"
            label="Collateral to withdraw"
            symbol={collateralToken.symbol}
            max={toInputValue(free, collateralToken.decimals)}
            blocked={
              record.collateralAmount === 0n
                ? "This position holds no collateral."
                : owes
                  ? priceBlock(collateral, debt)
                  : null
            }
            submitLabel="Review withdrawal"
            preview={(text) => {
              const check = checkRemoveCollateral({
                view: { withdrawableCollateral: free },
                token: collateralToken,
                text,
              });
              if (!check.ok) return check;
              return {
                ok: true,
                statement: `Withdraw ${describeAmount(check.amount, collateralToken)} of collateral.`,
                rows: after({ collateralAmount: record.collateralAmount - check.amount }),
                build: () =>
                  withdrawCollateralInstructions({ owner: signer!, market, ...common, amount: check.amount }),
              };
            }}
          />
        )}
      </div>
    </section>
  );
}

function outcomeRows(view: PositionAssessment | null, symbol: string): [string, string][] {
  if (!view) return [];
  const rows: [string, string][] = [["Health factor after", formatHealth(view.healthFactor)]];
  if (view.liquidationPrice !== null) {
    rows.push([`Liquidation below, per ${symbol}`, formatUsd(view.liquidationPrice)]);
  }
  return rows;
}

function defaultPair(pairs: [MarketPool, MarketPool][]) {
  // A stable asset is the usual thing to borrow: one without collateral use of its own.
  const pair = pairs.find(([, debt]) => debt.data.risk.liquidationThresholdBps === 0) ?? pairs[0];
  return pair ? { collateral: pair[0].address as string, debt: pair[1].address as string } : null;
}

function unique(pools: MarketPool[]) {
  return [...new Map(pools.map((pool) => [pool.address, pool])).values()];
}

function toOption(pool: MarketPool) {
  return { value: pool.address as string, label: `${pool.config.symbol}, ${pool.config.name}` };
}
