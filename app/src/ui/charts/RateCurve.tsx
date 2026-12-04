// Borrow rate against utilization, with the pool's current point. Labels are HTML so
// they stay legible at any width.
import { useState, type PointerEvent } from "react";

import { WAD } from "../../math/fixed.ts";
import { formatPercent } from "../../math/format.ts";
import { borrowRate, supplyRate, type RateModel } from "../../math/rate.ts";

const percentOf = (ratio: bigint) => Number((ratio * 10_000n) / WAD) / 100;
const ratioOf = (percent: number) => (BigInt(Math.round(percent * 100)) * WAD) / 10_000n;
const TABLE_POINTS = [0, 20, 40, 60, 80, 90, 100];

export function RateCurve({ model, utilization }: { model: RateModel; utilization: bigint }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const ceiling = Math.max(percentOf(borrowRate(model, WAD)), 1);
  const rateAt = (used: number) => percentOf(borrowRate(model, ratioOf(used)));
  const y = (rate: number) => 100 - (rate / ceiling) * 100;
  const points = Array.from({ length: 101 }, (_, used) => `${used},${y(rateAt(used))}`).join(" ");
  const kink = model.kinkBps / 100;
  const current = percentOf(utilization);
  const shown = hovered ?? current;
  const shownRatio = ratioOf(shown);
  const shownBorrow = borrowRate(model, shownRatio);

  function onMove(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    setHovered(Math.min(100, Math.max(0, Math.round(((event.clientX - box.left) / box.width) * 100))));
  }

  return (
    <figure className="flex flex-col gap-3">
      <figcaption className="flex flex-col gap-1">
        <span className="text-sm font-medium">Borrow rate by utilization</span>
        <span className="text-sm tabular-nums text-muted">
          At {shown.toFixed(0)}% used{hovered === null ? " (now)" : ""}: borrowers pay{" "}
          {formatPercent(shownBorrow)}, lenders earn{" "}
          {formatPercent(supplyRate(shownBorrow, shownRatio, model.reserveFactorBps))}
        </span>
      </figcaption>
      <div className="flex gap-2">
        <div aria-hidden="true" className="flex h-40 flex-col justify-between text-right text-xs tabular-nums text-muted">
          <span>{ceiling.toFixed(0)}%</span>
          <span>{(ceiling / 2).toFixed(0)}%</span>
          <span>0%</span>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div
            aria-hidden="true"
            className="relative h-40 touch-pan-y border-b border-line-strong"
            onPointerMove={onMove}
            onPointerDown={onMove}
            onPointerLeave={() => setHovered(null)}
          >
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
              {[0, 50].map((line) => (
                <line key={line} x1="0" x2="100" y1={line} y2={line} className="stroke-line" vectorEffect="non-scaling-stroke" />
              ))}
              <line x1={kink} x2={kink} y1="0" y2="100" strokeDasharray="4 4" className="stroke-line-strong" vectorEffect="non-scaling-stroke" />
              {hovered !== null && (
                <line x1={hovered} x2={hovered} y1="0" y2="100" className="stroke-muted" vectorEffect="non-scaling-stroke" />
              )}
              <polyline points={points} fill="none" strokeWidth="2" strokeLinejoin="round" className="stroke-chart" vectorEffect="non-scaling-stroke" />
            </svg>
            <span
              className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-canvas bg-chart"
              style={{ left: `${shown}%`, top: `${y(percentOf(shownBorrow))}%` }}
            />
          </div>
          <div aria-hidden="true" className="relative h-4 text-xs tabular-nums text-muted">
            <span className="absolute left-0">0% used</span>
            <span className="absolute -translate-x-1/2" style={{ left: `${kink}%` }}>
              kink {kink}%
            </span>
            {kink < 85 && <span className="absolute right-0">100%</span>}
          </div>
        </div>
      </div>
      <details className="text-sm">
        <summary className="flex h-10 items-center text-muted hover:text-ink">Show as a table</summary>
        <table className="w-full tabular-nums">
          <thead>
            <tr className="text-left text-muted">
              <th className="py-1 font-medium">Utilization</th>
              <th className="py-1 text-right font-medium">Borrow rate</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {TABLE_POINTS.map((used) => (
              <tr key={used}>
                <td className="py-1">{used}%</td>
                <td className="py-1 text-right">{rateAt(used).toFixed(2)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
