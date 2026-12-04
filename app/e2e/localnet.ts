// Starts a throwaway validator and faucet for the browser tests. Needs `anchor build`
// and `solana-test-validator`. Nothing outside this machine is contacted.
import { startFaucet } from "../scripts/localnet/faucet.ts";
import { startLocalnet } from "../scripts/localnet/network.ts";

// Away from the ports of `pnpm localnet`, so a running one is not mistaken for ours.
const RPC_PORT = 8999;
const FAUCET_PORT = 8998;

export default async function setup() {
  const localnet = await startLocalnet({
    rpcPort: RPC_PORT,
    faucetUrl: `http://127.0.0.1:${FAUCET_PORT}`,
  });
  const faucet = await startFaucet(localnet, FAUCET_PORT);
  process.env.E2E_DEPLOYMENT = JSON.stringify(localnet.deployment);
  return async () => {
    faucet.close();
    await localnet.stop();
  };
}
