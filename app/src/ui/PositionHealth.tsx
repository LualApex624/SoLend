// The health factor with the sentence that says what it means.
import { formatHealth } from "../math/format.ts";
import type { PositionAssessment, PositionStatus } from "../math/position.ts";

const STATUS: Record<PositionStatus, { text: string; tone: string }> = {
  "no-debt": { text: "Nothing is borrowed.", tone: "text-muted" },
  healthy: { text: "Healthy. Liquidation starts below 1.", tone: "text-muted" },
  "over-limit": { text: "Over the borrow limit. No new debt until it is back under.", tone: "text-warn" },
  liquidatable: { text: "Open to liquidation.", tone: "text-danger" },
};

export function PositionHealth({ view }: { view: PositionAssessment }) {
  const status = STATUS[view.status];
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm text-muted">Health factor</p>
      <p className="text-4xl font-semibold tabular-nums">{formatHealth(view.healthFactor)}</p>
      <p className={`text-sm ${status.tone}`}>{status.text}</p>
    </div>
  );
}
