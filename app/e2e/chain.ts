// Shared access to the local validator that the global setup starts.
import {
  airdropFactory,
  createSolanaRpc,
  createSolanaRpcSubscriptions,
  lamports,
  type Address,
} from "@solana/kit";

import { parseDeployment, type Deployment } from "../src/config/deployment.ts";

export const localDeployment = () => parseDeployment(JSON.parse(process.env.E2E_DEPLOYMENT!));

export const rpcOf = (deployment: Deployment) => createSolanaRpc(deployment.rpcUrl);

export async function airdrop(deployment: Deployment, recipient: Address, sol = 20n) {
  const rpc = rpcOf(deployment);
  const rpcSubscriptions = createSolanaRpcSubscriptions(deployment.rpcSubscriptionsUrl);
  await airdropFactory({ rpc, rpcSubscriptions } as never)({
    recipientAddress: recipient,
    lamports: lamports(sol * 1_000_000_000n),
    commitment: "confirmed",
  });
}
