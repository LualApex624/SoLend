// Amount, simulation, review, signature. The wallet is only asked after the user has
// read what the simulated transaction will do.
import type { Instruction } from "@solana/kit";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { explainError, unsettledSignature } from "../chain/errors.ts";
import { send, simulate } from "../chain/send.ts";
import { Button, Facts, Notice } from "./primitives.tsx";
import { useApp, useSession } from "./state.ts";
import { shortAddress } from "./model.ts";

export type Preview =
  | {
      ok: true;
      /** One sentence stating what the signature authorises. */
      statement: string;
      rows: [string, string][];
      build: () => Promise<Instruction[]>;
    }
  | { ok: false; message: string };

type Phase =
  | { name: "edit"; error?: string }
  | { name: "checking" }
  | {
      name: "review";
      /** The wallet the instructions were built for. */
      owner: string;
      preview: Extract<Preview, { ok: true }>;
      instructions: Instruction[];
      units: number;
    }
  | { name: "sending" }
  | { name: "done"; signature: string }
  /** The signature is set when a signed transaction may still go through. */
  | { name: "failed"; message: string; signature?: string | null };

export function TransactionForm({
  label,
  symbol,
  max,
  hint,
  blocked,
  submitLabel,
  preview,
}: {
  label: string;
  symbol: string;
  /** Text the Max button writes into the field, recomputed as the market moves. */
  max?: string;
  hint?: string;
  /** A reason the action cannot be attempted at all. */
  blocked?: string | null;
  submitLabel: string;
  preview: (text: string) => Preview;
}) {
  const { deployment, rpc, refresh } = useApp();
  const { signer, version, problem } = useSession();
  const [text, setText] = useState("");
  // Interest keeps accruing: after Max, the maximum is read again at review time.
  const [usingMax, setUsingMax] = useState(false);
  const [phase, setPhase] = useState<Phase>({ name: "edit" });
  const review = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const id = useId();

  useEffect(() => {
    if (phase.name === "review") review.current?.focus();
  }, [phase.name]);

  const busy = phase.name === "checking" || phase.name === "sending";
  const reviewing = phase.name === "review" && phase.owner === signer?.address ? phase : null;
  const stop = !signer ? (problem ?? "Connect a wallet to continue.") : blocked;

  const change = (next: string, isMax = false) => {
    setText(next);
    setUsingMax(isMax);
    setPhase({ name: "edit" });
  };

  async function onReview(event: FormEvent) {
    event.preventDefault();
    if (!signer || stop) return;
    const amount = usingMax && max !== undefined ? max : text;
    setText(amount);
    const result = preview(amount);
    if (!result.ok) {
      setPhase({ name: "edit", error: result.message });
      field.current?.focus();
      return;
    }
    setPhase({ name: "checking" });
    try {
      const instructions = await result.build();
      const { computeUnits } = await simulate({ rpc, signer, instructions, version });
      setPhase({ name: "review", owner: signer.address, preview: result, instructions, units: computeUnits });
    } catch (error) {
      setPhase({ name: "failed", message: explainError(error) });
    }
  }

  async function onSign(instructions: Instruction[]) {
    if (!signer) return;
    setPhase({ name: "sending" });
    try {
      const signature = await send({ deployment, signer, instructions, version });
      change("");
      setPhase({ name: "done", signature });
    } catch (error) {
      const signature = unsettledSignature(error);
      setPhase({ name: "failed", message: explainError(error), signature });
    }
    await refresh();
  }

  const error = phase.name === "edit" ? phase.error : undefined;

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={onReview} noValidate className="flex flex-col gap-2">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <div className="flex h-12 items-center gap-2 rounded-lg border border-line-strong bg-canvas pl-3 pr-1 has-[input:focus]:border-accent has-[input:focus]:outline-2 has-[input:focus]:outline-accent">
          <input
            ref={field}
            id={id}
            name="amount"
            inputMode="decimal"
            autoComplete="off"
            spellCheck={false}
            placeholder="0.00"
            value={text}
            disabled={busy}
            onChange={(event) => change(event.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={`${id}-note`}
            className="min-w-0 flex-1 bg-transparent text-lg tabular-nums outline-none placeholder:text-muted"
          />
          <span className="text-sm text-muted">{symbol}</span>
          {max !== undefined && (
            <Button tone="quiet" disabled={busy} onClick={() => change(max, true)}>
              Max
            </Button>
          )}
        </div>
        <p id={`${id}-note`} className={`text-sm ${error ? "text-danger" : "text-muted"}`} aria-live="polite">
          {error ?? hint ?? ""}
        </p>
        {!reviewing && (
          <Button tone="primary" type="submit" disabled={busy || Boolean(stop)}>
            {phase.name === "checking" ? "Simulating…" : phase.name === "sending" ? "Waiting for confirmation…" : submitLabel}
          </Button>
        )}
        {stop && <p className="text-sm text-muted">{stop}</p>}
      </form>

      {reviewing && signer && (
        <div
          ref={review}
          tabIndex={-1}
          role="group"
          aria-labelledby={`${id}-review`}
          className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4"
        >
          <h3 id={`${id}-review`} className="text-base font-semibold">
            Check before you sign
          </h3>
          <p className="text-sm">{reviewing.preview.statement}</p>
          <Facts
            rows={[
              ...reviewing.preview.rows,
              ["Network", deployment.cluster === "devnet" ? "Solana Devnet" : "Local validator"],
              ["Fee payer", shortAddress(signer.address)],
              ["Simulation", `Succeeded, ${reviewing.units.toLocaleString("en-US")} compute units`],
            ]}
          />
          <div className="flex flex-wrap gap-2">
            <Button tone="primary" onClick={() => onSign(reviewing.instructions)}>
              Sign and send
            </Button>
            <Button tone="quiet" onClick={() => setPhase({ name: "edit" })}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {phase.name === "done" && (
        <Notice role="status">
          <p className="font-medium">Transaction confirmed.</p>
          <SignatureLine signature={phase.signature} devnet={deployment.cluster === "devnet"} />
        </Notice>
      )}
      {phase.name === "failed" && (
        <Notice tone="danger" role="alert">
          <p>{phase.message}</p>
          {phase.signature && (
            <>
              <p className="mt-2 font-medium">
                It was signed and may still go through. Check your balances before trying again.
              </p>
              <SignatureLine signature={phase.signature} devnet={deployment.cluster === "devnet"} />
            </>
          )}
        </Notice>
      )}
    </div>
  );
}

function SignatureLine({ signature, devnet }: { signature: string; devnet: boolean }) {
  return (
    <>
      <p className="break-all text-muted">{signature}</p>
      {devnet && (
        <a
          className="underline underline-offset-4 hover:text-accent"
          href={`https://explorer.solana.com/tx/${signature}?cluster=devnet`}
          target="_blank"
          rel="noreferrer"
        >
          View on Solana Explorer
        </a>
      )}
    </>
  );
}
