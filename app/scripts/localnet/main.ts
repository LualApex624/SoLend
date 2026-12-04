// `pnpm localnet`: local validator, demo market, test faucet and price refresh.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { startFaucet } from "./faucet.ts";
import { startLocalnet } from "./network.ts";

const faucetPort = 8898;
const deploymentFile = fileURLToPath(new URL("../../public/deployment.json", import.meta.url));

console.log("Starting the local validator and creating the demo market...");
const localnet = await startLocalnet({ faucetUrl: `http://127.0.0.1:${faucetPort}` });
const faucet = await startFaucet(localnet, faucetPort);
writeFileSync(deploymentFile, `${JSON.stringify(localnet.deployment, null, 2)}\n`);
console.log(`Market ${localnet.deployment.market} is ready.`);
console.log("Run `pnpm dev` in another terminal. Press Ctrl+C here to stop everything.");

const stop = async () => {
  faucet.close();
  await localnet.stop();
  process.exit(0);
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
