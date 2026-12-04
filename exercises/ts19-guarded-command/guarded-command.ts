// Exercise 19: what stands between an operator command and a signature.

export const MAINNET_GENESIS_HASH = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKGLpA5E8Kd5H";
export const DEVNET_GENESIS_HASH = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
export const TESTNET_GENESIS_HASH = "4uhcVJyU9pJkvQyS88uRDiswHXSCkY3zQawwpjk2NsNY";

export const KEYPAIR_REFUSAL = "The keypair file must hold a list of 64 bytes.";
export const MAINNET_REFUSAL = "This node serves mainnet.";
export const NOT_DEVNET_REFUSAL = "This node is not Devnet.";
export const PUBLIC_REFUSAL = "This node serves a public network, not a local one.";
export const NEEDS_PERSON = "Sending needs a person at a terminal.";
export const DRY_RUN = "Dry run: nothing was signed or sent.";
export const NOT_CONFIRMED = "Not confirmed. Nothing was signed or sent.";

export type Cluster = "localnet" | "devnet";

/** The node, reduced to what a command asks of it. Steps are named by their label. */
export interface Network {
  genesisHash(): Promise<string>;
  /** Rejects when the network would refuse the step. Signs nothing. */
  simulate(step: string): Promise<void>;
  /** Signs and sends the step, then resolves to the signature. */
  send(step: string): Promise<string>;
}

export interface Terminal {
  /** False when the input is a pipe or a script. */
  interactive: boolean;
  ask(question: string): Promise<string>;
}

export interface Command {
  cluster: Cluster;
  /** May carry a personal key in its path or its query. */
  rpcUrl: string;
  steps: string[];
  /** True when no step builds on an earlier one. */
  independent: boolean;
  /** False keeps the command a dry run. */
  send: boolean;
  network: Network;
  terminal: Terminal;
  log(line: string): void;
}

/** How `Network.send` fails. */
export class SendFailure extends Error {
  /** Set when the transaction was signed and may still land. */
  readonly signature: string | null;

  constructor(message: string, signature: string | null) {
    super(message);
    this.signature = signature;
  }
}

/** Reads the content of a keypair file: a JSON list of 64 bytes. */
export function parseKeypair(content: string): Uint8Array {
  throw new Error("write your answer here");
}

/** Runs a command and resolves to the signatures of what was sent. */
export async function runCommand(command: Command): Promise<string[]> {
  throw new Error("write your answer here");
}
