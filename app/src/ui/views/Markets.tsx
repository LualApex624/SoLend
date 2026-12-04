import { useState } from "react";

import { depositInstructions, withdrawInstructions } from "../../chain/actions.ts";
import type { MarketPool } from "../../chain/market.ts";
import { formatAmount, formatBps, formatPercent, formatUsd, toInputValue } from "../../math/format.ts";
import { checkSupply, checkWithdraw, describeAmount } from "../../math/intents.ts";
import { lenderBalance } from "../../math/lender.ts";
import { min } from "../../math/fixed.ts";
import { RateCurve } from "../charts/RateCurve.tsx";
import { poolFigures, priceAge, tokenOf } from "../model.ts";
import { Choices, Facts, PageHeading } from "../primitives.tsx";
import { useApp, useSession } from "../state.ts";
import { TransactionForm } from "../TransactionForm.tsx";

export function MarketsView() {
  const { market, holdings } = useApp();
  const [selected, setSelected] = useState(market.pools[0]!.address);
  const pool = market.pools.find((entry) => entry.address === selected) ?? market.pools[0]!;

  return (
    <>
      <PageHeading title="Markets">
        Supply a token to earn the interest its borrowers pay. Select a pool to see its terms.
      </PageHeading>
      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="border-b border-line text-left text-muted">
              <th scope="col" className="py-2 pr-4 font-medium">Pool</th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">Price</th>
              <th scope="col" className="hidden py-2 pr-4 text-right font-medium md:table-cell">Supplied</th>
              <th scope="col" className="hidden py-2 pr-4 text-right font-medium md:table-cell">Borrowed</th>
              <th scope="col" className="hidden py-2 pr-4 text-right font-medium lg:table-cell">Utilization</th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">Supply rate</th>
              <th scope="col" className="py-2 text-right font-medium">Borrow rate</th>
              {holdings && (
                <th scope="col" className="hidden py-2 pl-4 text-right font-medium lg:table-cell">You supplied</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-line border-b border-line">
            {market.pools.map((entry) => {
              const figures = poolFigures(entry, market.now);
              const token = tokenOf(entry);
              const holding = holdings?.pools.find((item) => item.pool === entry.address);
              const active = entry.address === pool.address;
              return (
                <tr key={entry.address} className={active ? "bg-surface" : undefined}>
                  <th scope="row" className="text-left font-medium">
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelected(entry.address)}
                      className="flex min-h-14 w-full flex-col justify-center rounded-lg px-2 text-left transition-colors duration-150 ease-settle hover:bg-surface"
                    >
                      <span>{token.symbol}</span>
                      <span className="text-xs font-normal text-muted">{entry.config.name}</span>
                    </button>
                  </th>
                  <td className="pr-4 text-right">{entry.asset ? formatUsd(entry.asset.price.mid) : "No price"}</td>
                  <td className="hidden pr-4 text-right md:table-cell">{formatAmount(figures.supplied, token.decimals, 2)}</td>
                  <td className="hidden pr-4 text-right md:table-cell">{formatAmount(figures.borrowed, token.decimals, 2)}</td>
                  <td className="hidden pr-4 text-right lg:table-cell">{formatPercent(figures.utilization)}</td>
                  <td className="pr-4 text-right">{formatPercent(figures.supply)}</td>
                  <td className="pr-2 text-right">{formatPercent(figures.borrow)}</td>
                  {holdings && (
                    <td className="hidden pl-4 text-right lg:table-cell">
                      {holding?.shares
                        ? formatAmount(lenderBalance(figures.state, holding.shares), token.decimals, 4)
                        : "0"}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <PoolDetail key={pool.address} pool={pool} />
    </>
  );
}

function PoolDetail({ pool }: { pool: MarketPool }) {
  const { market, holdings } = useApp();
  const { signer } = useSession();
  const [mode, setMode] = useState<"supply" | "withdraw">("supply");
  const token = tokenOf(pool);
  const figures = poolFigures(pool, market.now);
  const { risk } = pool.data;
  const holding = holdings?.pools.find((item) => item.pool === pool.address);
  const shares = holding?.shares ?? 0n;
  const supplied = lenderBalance(figures.state, shares);
  const amount = (value: bigint) => describeAmount(value, token);

  return (
    <section aria-labelledby="pool-title" className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-1">
          <h2 id="pool-title" className="text-xl font-semibold">
            {token.symbol} pool
          </h2>
          <p className="text-sm text-muted">
            {pool.config.name}. {priceAge(pool, market.now)}.
          </p>
        </div>
        <RateCurve model={pool.data.rateModel} utilization={figures.utilization} />
        <Facts
          rows={[
            ["Available to borrow or withdraw", amount(figures.state.cash)],
            ["Supplied", amount(figures.supplied)],
            ["Borrowed", amount(figures.borrowed)],
            ["Utilization", formatPercent(figures.utilization)],
            ["Supply cap", amount(risk.supplyCap)],
            ["Share of interest kept as reserves", formatBps(pool.data.rateModel.reserveFactorBps)],
            ...(risk.liquidationThresholdBps > 0
              ? ([
                  ["Max loan to value as collateral", formatBps(risk.ltvBps)],
                  ["Liquidation threshold", formatBps(risk.liquidationThresholdBps)],
                  ["Liquidation bonus", formatBps(risk.liquidationBonusBps)],
                ] as [string, string][])
              : ([["Use as collateral", "Not accepted"]] as [string, string][])),
          ]}
        />
      </div>

      <div className="flex flex-col gap-4">
        <Choices
          legend="Action"
          value={mode}
          onChange={setMode}
          options={[
            { value: "supply", label: "Supply" },
            { value: "withdraw", label: "Withdraw" },
          ]}
        />
        <Facts
          rows={[
            ["In your wallet", signer && holding ? amount(holding.walletBalance) : "Not connected"],
            ["You supplied", signer && holding ? amount(supplied) : "Not connected"],
          ]}
        />
        {mode === "supply" ? (
          <TransactionForm
            key="supply"
            label="Amount to supply"
            symbol={token.symbol}
            max={holding ? toInputValue(holding.walletBalance, token.decimals) : undefined}
            submitLabel="Review supply"
            preview={(text) => {
              const check = checkSupply({
                pool: figures.state,
                token,
                wallet: holding?.walletBalance ?? 0n,
                text,
              });
              if (!check.ok) return check;
              return {
                ok: true,
                statement: `Supply ${amount(check.amount)} to the pool.`,
                rows: [
                  ["Earning now", formatPercent(figures.supply)],
                  ["Protection", "Fails if you would get 0.1% fewer shares"],
                ],
                build: () =>
                  depositInstructions({
                    owner: signer!,
                    pool,
                    holding: holding!,
                    amount: check.amount,
                    minSharesOut: check.minSharesOut,
                  }),
              };
            }}
          />
        ) : (
          <TransactionForm
            key="withdraw"
            label="Amount to withdraw"
            symbol={token.symbol}
            max={toInputValue(min(supplied, figures.state.cash), token.decimals)}
            blocked={signer && shares === 0n ? "You have not supplied to this pool." : null}
            submitLabel="Review withdrawal"
            preview={(text) => {
              const check = checkWithdraw({ pool: figures.state, token, shares, text });
              if (!check.ok) return check;
              return {
                ok: true,
                statement: `Withdraw ${amount(check.amount)} from the pool.`,
                rows: [["Protection", `Fails below ${amount(check.minAmountOut)}`]],
                build: () =>
                  withdrawInstructions({
                    owner: signer!,
                    pool,
                    holding: holding!,
                    shares: check.shares,
                    minAmountOut: check.minAmountOut,
                  }),
              };
            }}
          />
        )}
        <p className="text-sm text-muted">
          Interest accrues every second, so a supplied balance keeps growing between updates.
        </p>
      </div>
    </section>
  );
}
