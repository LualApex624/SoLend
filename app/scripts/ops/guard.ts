// What stands between a command and a signature: the right network, a key named on
// purpose, and the cluster name typed by a person.
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";

import {
  createKeyPairSignerFromBytes,
  createNoopSigner,
  isAddress,
  type KeyPairSigner,
} from "@solana/kit";

import { createRpc } from "../../src/chain/rpc.ts";
import {
  assertAllowedGenesis,
  parseDeployment,
  type Cluster,
  type Deployment,
} from "../../src/config/deployment.ts";

/** Reads a deployment file and refuses a node that does not serve the cluster it names. */
export async function connect(file: string) {
  const deployment = parseDeployment(JSON.parse(readFileSync(file, "utf8")));
  return { deployment, rpc: await checkedRpc(deployment) };
}

export async function checkedRpc(deployment: Pick<Deployment, "cluster" | "rpcUrl">) {
  const rpc = createRpc(deployment.rpcUrl);
  assertAllowedGenesis(await rpc.getGenesisHash().send(), deployment.cluster);
  return rpc;
}

export function parseKeypair(content: string): Uint8Array {
  // The message never quotes the content: it may be a key in another format.
  const refuse = () => new Error("The keypair file must hold a list of 64 bytes.");
  let bytes: unknown;
  try {
    bytes = JSON.parse(content);
  } catch {
    throw refuse();
  }
  const isByte = (value: unknown) => Number.isInteger(value) && Number(value) >= 0 && Number(value) < 256;
  if (!Array.isArray(bytes) || bytes.length !== 64 || !bytes.every(isByte)) throw refuse();
  return new Uint8Array(bytes as number[]);
}

/** The key stays in memory, in a form that cannot be exported again. */
export async function loadSigner(file: string): Promise<KeyPairSigner> {
  return createKeyPairSignerFromBytes(parseKeypair(readFileSync(file, "utf8")));
}

export function confirmed(answer: string, cluster: string): boolean {
  return answer.trim() === cluster;
}

export type Confirm = (cluster: string) => Promise<boolean>;

/** Asks at a terminal. A pipe or a script cannot answer for a person. */
export const askAtTerminal: Confirm = async (cluster) => {
  if (!process.stdin.isTTY) throw new Error("Sending needs a person at a terminal.");
  const reader = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return confirmed(await reader.question(`Type ${cluster} to sign and send: `), cluster);
  } finally {
    reader.close();
  }
};

export function parseCluster(value: string): Cluster {
  if (value !== "devnet" && value !== "localnet") throw new Error("--cluster takes devnet or localnet.");
  return value;
}

/** A key file signs. An address alone only rehearses: nothing it names can be sent. */
export async function chooseSigner(input: { keypair?: string; authority?: string; send: boolean }) {
  if (input.keypair) return loadSigner(input.keypair);
  if (input.send) throw new Error("--send needs --keypair.");
  if (!input.authority || !isAddress(input.authority)) {
    throw new Error("Name the signer: --keypair <file>, or --authority <address> for a dry run.");
  }
  return createNoopSigner(input.authority);
}
