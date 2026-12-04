// The one figure a borrower watches: where the collateral price stands against the
// two prices that change what the position may do.
import { formatBps, formatUsd } from "../../math/format.ts";
import type { PositionAssessment } from "../../math/position.ts";

export function PriceRuler({
  symbol,
  current,
  view,
}: {
  symbol: string;
  current: bigint;
  view: PositionAssessment;
}) {
  const { liquidationPrice, borrowLimitPrice, fallToLiquidationBps, status } = view;
  if (liquidationPrice === null || borrowLimitPrice === null) return null;

  const prices = [current, liquidationPrice, borrowLimitPrice];
  const low = (prices.reduce((a, b) => (a < b ? a : b)) * 70n) / 100n;
  const high = (prices.reduce((a, b) => (a > b ? a : b)) * 115n) / 100n;
  const at = (price: bigint) => Number(((price - low) * 10_000n) / (high - low)) / 100;

  const sentence =
    status === "liquidatable"
      ? "This position can be liquidated now."
      : `${symbol} can fall ${formatBps(fallToLiquidationBps ?? 0)} before this position can be liquidated.`;

  return (
    <figure className="flex flex-col gap-4">
      <figcaption className="text-lg font-medium">{sentence}</figcaption>
      <div aria-hidden="true" className="relative h-12">
        <div className="absolute inset-x-0 top-4 flex h-4 overflow-hidden rounded-sm bg-surface outline outline-line">
          <div className="border-r-2 border-danger bg-danger-soft" style={{ width: `${at(liquidationPrice)}%` }} />
          <div
            className="border-r-2 border-warn bg-warn-soft"
            style={{ width: `${Math.max(at(borrowLimitPrice) - at(liquidationPrice), 0)}%` }}
          />
        </div>
        <div
          className="absolute top-0 h-12 w-1 -translate-x-1/2 rounded-full bg-ink outline-2 outline-canvas transition-[left] duration-200 ease-settle"
          style={{ left: `${at(current)}%` }}
        />
      </div>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm tabular-nums sm:grid-cols-3">
        <Mark swatch="bg-danger" label="Liquidation price" value={formatUsd(liquidationPrice)} />
        <Mark swatch="bg-warn" label="Borrow limit price" value={formatUsd(borrowLimitPrice)} />
        <Mark swatch="bg-ink" label={`${symbol} now`} value={formatUsd(current)} />
      </dl>
    </figure>
  );
}

function Mark({ swatch, label, value }: { swatch: string; label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="flex items-center gap-2 text-muted">
        <span aria-hidden="true" className={`h-3 w-1 rounded-full ${swatch}`} />
        {label}
      </dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}
