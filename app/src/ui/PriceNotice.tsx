// Says which prices block actions, and lets the oracle authority publish them again.
import { useState } from "react";

import { publishPriceInstructions } from "../chain/actions.ts";
import { explainError } from "../chain/errors.ts";
import { send } from "../chain/send.ts";
import { Button, Notice } from "./primitives.tsx";
import { useApp, useSession } from "./state.ts";
import { PRICE_PROBLEMS, priceAge } from "./model.ts";

export function PriceNotice() {
  const { market, deployment, refresh } = useApp();
  const { signer, version } = useSession();
  const [phase, setPhase] = useState<{ busy: boolean; error?: string }>({ busy: false });
  const blocked = market.pools.filter((pool) => pool.priceStatus !== "ok");
  if (blocked.length === 0) return null;

  // Only the key that wrote a demo price can publish it again.
  const stale = blocked.filter(
    (pool) => pool.priceStatus === "stale" && pool.quote?.writeAuthority === signer?.address,
  );

  async function republish() {
    if (!signer) return;
    setPhase({ busy: true });
    try {
      const instructions = await Promise.all(
        stale.map(async (pool) => {
          const { price, confidence, exponent } = pool.quote!;
          return publishPriceInstructions({ authority: signer, pool, price, confidence, exponent });
        }),
      );
      await send({ deployment, signer, version, instructions: instructions.flat() });
      await refresh();
      setPhase({ busy: false });
    } catch (error) {
      setPhase({ busy: false, error: explainError(error) });
    }
  }

  return (
    <Notice tone="warn" role="status">
      <p className="font-medium">
        Borrowing, withdrawing collateral against a debt and liquidating wait for usable prices.
      </p>
      <ul>
        {blocked.map((pool) => (
          <li key={pool.address}>
            {pool.config.symbol}:{" "}
            {PRICE_PROBLEMS[pool.priceStatus as keyof typeof PRICE_PROBLEMS]}{" "}
            {priceAge(pool, market.now)}.
          </li>
        ))}
      </ul>
      {stale.length > 0 && (
        <div className="flex flex-col items-start gap-2 pt-2">
          <p>Your wallet wrote these prices. Publishing keeps the last values and dates them now.</p>
          <Button disabled={phase.busy} onClick={republish}>
            {phase.busy ? "Publishing…" : "Sign and publish prices"}
          </Button>
          {phase.error && <p role="alert">{phase.error}</p>}
        </div>
      )}
    </Notice>
  );
}
