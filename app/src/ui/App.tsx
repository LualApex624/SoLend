import { createSolanaRpc } from "@solana/kit";
import { useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import useSWR, { useSWRConfig } from "swr";

import { explainError } from "../chain/errors.ts";
import { fetchMarket } from "../chain/market.ts";
import { fetchHoldings } from "../chain/positions.ts";
import { assertAllowedGenesis, parseDeployment, type Deployment } from "../config/deployment.ts";
import { PriceNotice } from "./PriceNotice.tsx";
import { Button, Notice } from "./primitives.tsx";
import { AppContext, useSession, type AppState } from "./state.ts";
import { BorrowView } from "./views/Borrow.tsx";
import { LiquidationsView } from "./views/Liquidations.tsx";
import { MarketsView } from "./views/Markets.tsx";
import { RiskView } from "./views/Risk.tsx";
import { WalletMenu, WalletProvider } from "./Wallet.tsx";

const REFRESH_MS = 10_000;

const VIEWS = [
  { id: "markets", label: "Markets", view: MarketsView },
  { id: "borrow", label: "Borrow", view: BorrowView },
  { id: "liquidations", label: "Liquidations", view: LiquidationsView },
  { id: "risk", label: "Risk", view: RiskView },
] as const;

/** Null when the app has not been pointed at a market yet. */
async function loadDeployment(): Promise<Deployment | null> {
  const response = await fetch("/deployment.json", { cache: "no-store" });
  if (!response.headers.get("content-type")?.includes("json")) return null;
  const deployment = parseDeployment(await response.json());
  const rpc = createSolanaRpc(deployment.rpcUrl);
  assertAllowedGenesis(await rpc.getGenesisHash().send(), deployment.cluster);
  return deployment;
}

export function App() {
  const { data, error, mutate } = useSWR("deployment", loadDeployment, {
    revalidateOnFocus: false,
    shouldRetryOnError: false,
  });

  if (error) {
    return (
      <Standalone title="The app cannot reach its market">
        <Notice tone="danger" role="alert">
          {explainError(error)}
        </Notice>
        <Button onClick={() => mutate()}>Try again</Button>
      </Standalone>
    );
  }
  if (data === undefined) return <Standalone title="Reading the configuration…" />;
  if (data === null) {
    return (
      <Standalone title="No market is configured">
        <p className="text-muted">
          Build the programs with <code>anchor build</code>, then start a local market from the{" "}
          <code>app</code> folder with <code>pnpm localnet</code> and reload this page.
        </p>
      </Standalone>
    );
  }
  return (
    <WalletProvider deployment={data}>
      <Market deployment={data} />
    </WalletProvider>
  );
}

function Standalone({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-4 px-4">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {children}
    </main>
  );
}

function Market({ deployment }: { deployment: Deployment }) {
  const rpc = useMemo(() => createSolanaRpc(deployment.rpcUrl), [deployment.rpcUrl]);
  const { signer } = useSession();
  const market = useSWR(["market", deployment.market], () => fetchMarket(rpc, deployment), {
    refreshInterval: REFRESH_MS,
  });
  const holdings = useSWR(
    signer && market.data ? ["holdings", deployment.market, signer.address] : null,
    async () => fetchHoldings(rpc, await fetchMarket(rpc, deployment), signer!.address),
    { refreshInterval: REFRESH_MS },
  );
  const current = useRoute();
  const { mutate } = useSWRConfig();

  if (!market.data) {
    return market.error ? (
      <Standalone title="The market could not be read">
        <Notice tone="danger" role="alert">
          {explainError(market.error)}
        </Notice>
        <Button onClick={() => market.mutate()}>Try again</Button>
      </Standalone>
    ) : (
      <Standalone title="Reading the market…" />
    );
  }

  const state: AppState = {
    deployment,
    rpc,
    market: market.data,
    holdings: signer ? holdings.data : undefined,
    refresh: async () => {
      await Promise.all([
        market.mutate(),
        holdings.mutate(),
        mutate((key) => Array.isArray(key) && key[0] === "borrows"),
      ]);
    },
  };
  const View = current.view;

  return (
    <AppContext.Provider value={state}>
      <a
        href="#content"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("content")?.focus();
        }}
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-30 focus:rounded-lg focus:bg-canvas focus:px-4 focus:py-2"
      >
        Skip to content
      </a>
      <div className="flex min-h-dvh flex-col">
        <header className="border-b border-line">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 px-4 sm:px-6">
            <div className="flex h-16 flex-1 items-center gap-3 md:flex-none">
              <a href="#markets" translate="no" className="text-lg font-semibold tracking-tight">
                SoLend
              </a>
              <span className="rounded-md border border-line px-2 text-xs leading-6 text-muted">
                {deployment.cluster === "devnet" ? "Devnet" : "Localnet"}
              </span>
            </div>
            <nav
              aria-label="Main"
              className="order-last -mx-1 flex w-full gap-1 overflow-x-auto pb-2 md:order-none md:mx-0 md:w-auto md:flex-1 md:pb-0"
            >
              {VIEWS.map((view) => (
                <a
                  key={view.id}
                  href={`#${view.id}`}
                  aria-current={view.id === current.id ? "page" : undefined}
                  className="flex h-10 items-center rounded-lg px-3 text-sm font-medium text-muted transition-colors duration-150 ease-settle hover:bg-surface hover:text-ink aria-[current=page]:bg-surface aria-[current=page]:text-ink"
                >
                  {view.label}
                </a>
              ))}
            </nav>
            <div className="flex h-16 items-center">
              <WalletMenu />
            </div>
          </div>
        </header>
        <main id="content" tabIndex={-1} className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 py-8 outline-none sm:px-6 sm:py-12">
          {market.error && (
            <Notice tone="warn" role="status">
              The figures on screen could not be refreshed. {explainError(market.error)}
            </Notice>
          )}
          <PriceNotice />
          <View />
        </main>
        <footer className="border-t border-line">
          <p className="mx-auto max-w-6xl px-4 py-6 text-sm text-muted sm:px-6">
            SoLend is an educational project. Its programs are not audited and run on test networks
            only, with tokens that have no value. Prices come from a demo oracle that a test key can
            rewrite.
          </p>
        </footer>
      </div>
    </AppContext.Provider>
  );
}

function useRoute() {
  const hash = useSyncExternalStore(
    (notify) => {
      window.addEventListener("hashchange", notify);
      return () => window.removeEventListener("hashchange", notify);
    },
    () => window.location.hash,
  );
  // A new view starts at its heading, as a page load would.
  useEffect(() => {
    // Recent browsers return a promise here, which React would take for a cleanup.
    window.scrollTo(0, 0);
  }, [hash]);
  return VIEWS.find((view) => `#${view.id}` === hash) ?? VIEWS[0];
}
