// Simulation first, signature second. The user reads the outcome of the former before
// the wallet is asked for the latter.
import {
  appendTransactionMessageInstructions,
  createClient,
  createSolanaRpcSubscriptions,
  createTransactionMessage,
  estimateResourceLimitsFactory,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  type GetLatestBlockhashApi,
  type Instruction,
  type Rpc,
  type SimulateTransactionApi,
  type TransactionSigner,
} from "@solana/kit";
import {
  rpcConnection,
  rpcSubscriptionsConnection,
  rpcTransactionPlanner,
  rpcTransactionPlanSendingExecutor,
} from "@solana/kit-plugin-rpc";
import { signer as signerPlugin } from "@solana/kit-plugin-signer";

import type { Deployment } from "../config/deployment.ts";
import { createRpc } from "./rpc.ts";

export type TransactionVersion = 0 | 1;

const MAX_COMPUTE_UNITS = 1_400_000;
// A pool accrues only if a second has passed since its last update, which costs about
// 9,000 units. A simulation can miss that for both pools of a liquidation.
const ACCRUAL_HEADROOM = 40_000;

/** Limit set on a sent transaction. Spare units are free while no priority fee is paid. */
export function computeUnitLimit(estimate: number): number {
  return Math.min(MAX_COMPUTE_UNITS, Math.ceil(estimate * 1.15) + ACCRUAL_HEADROOM);
}

export async function simulate(input: {
  rpc: Rpc<GetLatestBlockhashApi & SimulateTransactionApi>;
  signer: TransactionSigner;
  instructions: Instruction[];
  version: TransactionVersion;
}): Promise<{ computeUnits: number }> {
  const { value: blockhash } = await input.rpc.getLatestBlockhash().send();
  const message = pipe(
    createTransactionMessage({ version: input.version }),
    (draft) => setTransactionMessageFeePayerSigner(input.signer, draft),
    (draft) => setTransactionMessageLifetimeUsingBlockhash(blockhash, draft),
    (draft) => appendTransactionMessageInstructions(input.instructions, draft),
  );
  const limits = await estimateResourceLimitsFactory({ rpc: input.rpc })(message);
  return { computeUnits: limits.computeUnitLimit };
}

export async function send(input: {
  deployment: Deployment;
  signer: TransactionSigner;
  instructions: Instruction[];
  version: TransactionVersion;
}): Promise<string> {
  // Assembled here rather than with `solanaRpc`, which offers no way to pass a connection
  // that waits out a rate limit.
  const sender = createClient()
    .use(signerPlugin(input.signer))
    .use(rpcConnection(createRpc(input.deployment.rpcUrl)))
    .use(rpcSubscriptionsConnection(createSolanaRpcSubscriptions(input.deployment.rpcSubscriptionsUrl)))
    .use(rpcTransactionPlanner({ version: input.version }))
    .use(rpcTransactionPlanSendingExecutor({ getComputeUnitLimitFromEstimate: computeUnitLimit }));
  const result = await sender.sendTransaction(input.instructions);
  return result.context.signature;
}
