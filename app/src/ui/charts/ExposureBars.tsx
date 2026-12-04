// One series, so no legend: every bar carries its own label and value.
import { formatUsd } from "../../math/format.ts";

export function ExposureBars({
  steps,
  totalDebt,
}: {
  steps: { dropPercent: number; positions: number; debtValue: bigint }[];
  totalDebt: bigint;
}) {
  const share = (debt: bigint) => (totalDebt === 0n ? 0 : Number((debt * 10_000n) / totalDebt) / 100);
  return (
    <ul className="flex flex-col divide-y divide-line border-y border-line">
      {steps.map((step) => (
        <li key={step.dropPercent} className="grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-1 py-3 text-sm tabular-nums">
          <span className="font-medium">{step.dropPercent}% fall</span>
          <span aria-hidden="true" className="h-3 rounded-r-sm bg-surface">
            <span
              className="block h-full rounded-r-sm bg-chart transition-[width] duration-200 ease-settle"
              style={{ width: `${share(step.debtValue)}%` }}
            />
          </span>
          <span className="col-start-2 text-muted">
            {formatUsd(step.debtValue)} of debt in {step.positions}{" "}
            {step.positions === 1 ? "position" : "positions"}
          </span>
        </li>
      ))}
    </ul>
  );
}
