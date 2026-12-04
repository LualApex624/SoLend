// Wallet Standard connection. On localnet a throwaway signer that lives in memory can
// stand in for a wallet; no key is ever read from or written to a file.
import { createClient, generateKeyPairSigner, type KeyPairSigner } from "@solana/kit";
import { walletSigner } from "@solana/kit-plugin-wallet";
import {
  useConnect,
  useConnectedWallet,
  useDisconnect,
  useWallets,
} from "@solana/kit-plugin-wallet/react";
import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";

import { explainError } from "../chain/errors.ts";
import type { Cluster, Deployment } from "../config/deployment.ts";
import { formatAmount } from "../math/format.ts";
import { Button } from "./primitives.tsx";
import { SessionContext, useApp, useSession, type Session } from "./state.ts";
import { shortAddress } from "./model.ts";
import { AppError } from "../appError.ts";

function createWalletClient(cluster: Cluster) {
  return createClient().use(walletSigner({ chain: `solana:${cluster}` }));
}

interface Controls {
  client: ReturnType<typeof createWalletClient>;
  local: KeyPairSigner | null;
  setLocal: (signer: KeyPairSigner | null) => void;
}

const ControlsContext = createContext<Controls | null>(null);

export function WalletProvider({ deployment, children }: { deployment: Deployment; children: ReactNode }) {
  const client = useMemo(() => createWalletClient(deployment.cluster), [deployment.cluster]);
  const [local, setLocal] = useState<KeyPairSigner | null>(null);
  const connected = useConnectedWallet(client);

  const session = useMemo((): Session => {
    if (local) return { signer: local, version: 1, problem: null };
    if (!connected) return { signer: null, version: 1, problem: null };
    const versions = connected.supportedTransactionVersions;
    if (!connected.signer || !(versions.has(1) || versions.has(0))) {
      return { signer: null, version: 0, problem: "This wallet cannot sign versioned transactions." };
    }
    return { signer: connected.signer, version: versions.has(1) ? 1 : 0, problem: null };
  }, [local, connected]);

  return (
    <ControlsContext.Provider value={{ client, local, setLocal }}>
      <SessionContext.Provider value={session}>{children}</SessionContext.Provider>
    </ControlsContext.Provider>
  );
}

export function WalletMenu() {
  const controls = useContext(ControlsContext)!;
  const { deployment, holdings, refresh } = useApp();
  const { signer } = useSession();
  const wallets = useWallets(controls.client);
  const connect = useConnect(controls.client);
  const disconnect = useDisconnect(controls.client);
  const [open, setOpen] = useState(false);
  const [funding, setFunding] = useState<{ busy: boolean; error?: string }>({ busy: false });
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    const onPointer = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  async function createTestWallet() {
    controls.setLocal(await generateKeyPairSigner());
  }

  async function requestFunds() {
    if (!signer || !deployment.faucetUrl) return;
    setFunding({ busy: true });
    try {
      const response = await fetch(`${deployment.faucetUrl}/fund`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ address: signer.address }),
      });
      if (!response.ok) throw new AppError(await response.text());
      await refresh();
      setFunding({ busy: false });
    } catch (error) {
      setFunding({ busy: false, error: explainError(error) });
    }
  }

  async function leave() {
    if (controls.local) controls.setLocal(null);
    else disconnect.dispatch();
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div ref={container} className="relative">
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={panel}
        onClick={() => setOpen((value) => !value)}
        className={`inline-flex h-10 items-center rounded-lg px-4 text-sm font-medium tabular-nums transition-colors duration-150 ease-settle ${
          signer
            ? "border border-line-strong hover:bg-surface"
            : "bg-accent text-on-accent hover:bg-accent-strong"
        }`}
      >
        {signer ? shortAddress(signer.address) : "Connect wallet"}
      </button>

      {open && (
        <div
          id={panel}
          className="absolute right-0 top-12 z-20 flex w-72 flex-col gap-3 rounded-xl border border-line bg-canvas p-4 shadow-raised"
        >
          {signer ? (
            <>
              <div className="flex flex-col gap-1">
                <p className="text-sm text-muted">
                  {controls.local ? "Temporary test wallet" : "Connected wallet"}
                </p>
                <p className="break-all text-sm font-medium">{signer.address}</p>
                {holdings && (
                  <p className="text-sm tabular-nums text-muted">
                    {formatAmount(holdings.lamports, 9, 4)} SOL for fees
                  </p>
                )}
              </div>
              {deployment.faucetUrl && (
                <Button tone="primary" disabled={funding.busy} onClick={requestFunds}>
                  {funding.busy ? "Sending test funds…" : "Get test funds"}
                </Button>
              )}
              {funding.error && (
                <p role="alert" className="text-sm text-danger">
                  {funding.error}
                </p>
              )}
              <Button onClick={leave}>Disconnect</Button>
            </>
          ) : (
            <>
              {wallets.length === 0 && (
                <p className="text-sm text-muted">
                  No Solana wallet was found in this browser for this network.
                </p>
              )}
              {wallets.map((wallet) => (
                <Button
                  key={wallet.name}
                  disabled={connect.isRunning}
                  onClick={() => connect.dispatch(wallet)}
                  className="justify-start gap-3"
                >
                  <img src={wallet.icon} alt="" width={20} height={20} />
                  {wallet.name}
                </Button>
              ))}
              {deployment.cluster === "localnet" && (
                <>
                  <Button tone="primary" onClick={createTestWallet}>
                    Use a temporary test wallet
                  </Button>
                  <p className="text-sm text-muted">
                    It exists in this tab only and disappears when you reload.
                  </p>
                </>
              )}
              {Boolean(connect.error) && (
                <p role="alert" className="text-sm text-danger">
                  {explainError(connect.error)}
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
