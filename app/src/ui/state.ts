// What every view reads: the deployment, the latest market snapshot and the wallet.
import type { createSolanaRpc, TransactionSigner } from "@solana/kit";
import { createContext, useContext } from "react";

import type { MarketSnapshot } from "../chain/market.ts";
import type { Holdings } from "../chain/positions.ts";
import type { TransactionVersion } from "../chain/send.ts";
import type { Deployment } from "../config/deployment.ts";

export interface AppState {
  deployment: Deployment;
  rpc: ReturnType<typeof createSolanaRpc>;
  market: MarketSnapshot;
  /** Undefined while loading or without a wallet. */
  holdings: Holdings | undefined;
  refresh: () => Promise<void>;
}

export interface Session {
  signer: TransactionSigner | null;
  version: TransactionVersion;
  /** Why a connected wallet cannot be used, if it cannot. */
  problem: string | null;
}

export const AppContext = createContext<AppState | null>(null);
export const SessionContext = createContext<Session>({ signer: null, version: 1, problem: null });

export function useApp(): AppState {
  const state = useContext(AppContext);
  if (!state) throw new Error("useApp needs an AppContext.");
  return state;
}

export function useSession(): Session {
  return useContext(SessionContext);
}
