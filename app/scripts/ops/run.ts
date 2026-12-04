// Runs the steps of a command: show them, simulate, and sign only for a person who agrees.
import type { Instruction, TransactionSigner } from "@solana/kit";

import { explainError, unsettledSignature } from "../../src/chain/errors.ts";
import { send, simulate } from "../../src/chain/send.ts";
import type { Deployment } from "../../src/config/deployment.ts";
import type { Confirm } from "./guard.ts";

export interface Step {
  label: string;
  /** All of them go into one transaction. */
  instructions: Instruction[];
}

const CHAIN = { simulate, send };

export async function execute(input: {
  deployment: Deployment;
  rpc: Parameters<typeof simulate>[0]["rpc"];
  signer: TransactionSigner;
  steps: Step[];
  /** False keeps the command a dry run. */
  send: boolean;
  /** Steps that do not build on each other can all be simulated before the first one. */
  independent: boolean;
  confirm: Confirm;
  log: (line: string) => void;
  chain?: typeof CHAIN;
}): Promise<string[]> {
  const { deployment, rpc, signer, steps, log, chain = CHAIN } = input;
  const version = 0 as const;
  // The path and query of an RPC address often carry a personal key.
  log(`Network: ${deployment.cluster} (${new URL(deployment.rpcUrl).host})`);
  log(`Signer and fee payer: ${signer.address}`);
  log(`${steps.length} transaction(s):`);
  for (const step of steps) log(`  ${step.label}`);

  for (const step of input.independent ? steps : steps.slice(0, 1)) {
    const { computeUnits } = await chain.simulate({ rpc, signer, instructions: step.instructions, version });
    log(`Simulated "${step.label}": success, ${computeUnits} compute units.`);
  }
  if (!input.independent && steps.length > 1) {
    log("The other transactions build on the first one, so each is simulated just before it is signed.");
  }
  if (!input.send) {
    log("Dry run: nothing was signed or sent.");
    return [];
  }
  if (!(await input.confirm(deployment.cluster))) {
    log("Not confirmed. Nothing was signed or sent.");
    return [];
  }

  const signatures: string[] = [];
  for (const step of steps) {
    try {
      const signature = await chain.send({ deployment, signer, instructions: step.instructions, version });
      signatures.push(signature);
      log(`Sent "${step.label}": ${signature}`);
    } catch (error) {
      const unsettled = unsettledSignature(error);
      if (unsettled) log(`This transaction may still go through: ${unsettled}`);
      log(`Stopped at "${step.label}". ${signatures.length} transaction(s) before it are on chain.`);
      throw new Error(explainError(error), { cause: error });
    }
  }
  return signatures;
}
