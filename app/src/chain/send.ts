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
  isSolanaError,
  SOLANA_ERROR__BLOCK_HEIGHT_EXCEEDED,
  type GetLatestBlockhashApi,
  type GetSignatureStatusesApi,
  type Instruction,
  type Rpc,
  type Signature,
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

import { AppError } from "../appError.ts";
import type { Deployment } from "../config/deployment.ts";
import { causes, unsettledSignature } from "./errors.ts";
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

const POLL_MS = 2_000;
// A blockhash stays valid for about 90 seconds. After that a transaction can no longer land.
const GIVE_UP_AFTER_MS = 90_000;

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/**
 * Asks the node what became of a signed transaction whose confirmation failed. The
 * confirmation waits on a WebSocket, which a public node sometimes refuses after it has
 * accepted the transaction. Returns once the transaction is confirmed, throws if it was
 * processed and failed, and returns null if it never showed up.
 */
export async function followUnsettled(
  rpc: Rpc<GetSignatureStatusesApi>,
  signature: Signature,
  wait: (ms: number) => Promise<void> = sleep,
): Promise<"confirmed" | null> {
  for (let waited = 0; waited <= GIVE_UP_AFTER_MS; waited += POLL_MS) {
    const { value } = await rpc.getSignatureStatuses([signature]).send();
    const status = value[0];
    if (status?.err) {
      throw new AppError("The network processed the transaction and refused it. Nothing changed.");
    }
    if (status?.confirmationStatus === "confirmed" || status?.confirmationStatus === "finalized") {
      return "confirmed";
    }
    await wait(POLL_MS);
  }
  return null;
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
  try {
    const result = await sender.sendTransaction(input.instructions);
    return result.context.signature;
  } catch (error) {
    // A transaction that expired is known not to have landed. Any other failure after the
    // signature may follow a success, so the node is asked before reporting it.
    const signature = unsettledSignature(error);
    const expired = causes(error).some((cause) => isSolanaError(cause, SOLANA_ERROR__BLOCK_HEIGHT_EXCEEDED));
    if (signature === null || expired) throw error;
    if ((await followUnsettled(createRpc(input.deployment.rpcUrl), signature)) === "confirmed") return signature;
    throw error;
  }
}
