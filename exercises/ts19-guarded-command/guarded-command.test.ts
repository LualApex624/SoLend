import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  DEVNET_GENESIS_HASH,
  DRY_RUN,
  KEYPAIR_REFUSAL,
  MAINNET_GENESIS_HASH,
  MAINNET_REFUSAL,
  NEEDS_PERSON,
  NOT_CONFIRMED,
  NOT_DEVNET_REFUSAL,
  parseKeypair,
  PUBLIC_REFUSAL,
  runCommand,
  SendFailure,
  TESTNET_GENESIS_HASH,
  type Cluster,
} from "./guarded-command.ts";

const PRIVATE_CHAIN = "11111111111111111111111111111111";

interface Options {
  cluster?: Cluster;
  genesis?: string;
  independent?: boolean;
  send?: boolean;
  interactive?: boolean;
  answer?: string;
  /** Step the simulation refuses. */
  refused?: string;
  /** Step whose sending fails, and how. */
  broken?: { step: string; failure: Error };
}

/** A fake node and a fake terminal that record, in order, everything asked of them. */
function harness(options: Options = {}) {
  const events: string[] = [];
  const lines: string[] = [];
  const run = () =>
    runCommand({
      cluster: options.cluster ?? "devnet",
      rpcUrl: "https://node.example:8443/path-token/rpc?api-key=query-token",
      steps: ["First", "Second", "Third"],
      independent: options.independent ?? true,
      send: options.send ?? false,
      network: {
        async genesisHash() {
          events.push("genesis");
          return options.genesis ?? DEVNET_GENESIS_HASH;
        },
        async simulate(step) {
          events.push(`simulate ${step}`);
          if (step === options.refused) throw new Error("refused by the network");
        },
        async send(step) {
          events.push(`send ${step}`);
          if (step === options.broken?.step) throw options.broken.failure;
          return `signature of ${step}`;
        },
      },
      terminal: {
        interactive: options.interactive ?? true,
        async ask(question) {
          events.push(`ask ${question}`);
          return options.answer ?? "devnet";
        },
      },
      log: (line) => lines.push(line),
    });
  return { run, events, lines };
}

const SIMULATIONS = ["simulate First", "simulate Second", "simulate Third"];
const QUESTION = "ask Type devnet to sign and send: ";

describe("the keypair file", () => {
  const refusal = (content: string) => {
    try {
      parseKeypair(content);
    } catch (error) {
      return error as Error;
    }
    return assert.fail(`accepted: ${content.slice(0, 40)}`);
  };

  it("is read when it holds 64 bytes", () => {
    const bytes = Array.from({ length: 64 }, (_, index) => 255 - index);

    assert.deepEqual(parseKeypair(`${JSON.stringify(bytes)}\n`), new Uint8Array(bytes));
  });

  it("is refused when the list is not 64 bytes", () => {
    const filled = (value: unknown) => JSON.stringify(Array(64).fill(value));
    const wrong = [
      "[]",
      JSON.stringify(Array(63).fill(1)),
      JSON.stringify(Array(65).fill(1)),
      filled(256),
      filled(-1),
      filled(1.5),
      filled("1"),
      filled(null),
      "null",
      "{}",
    ];
    for (const content of wrong) {
      assert.equal(refusal(content).message, KEYPAIR_REFUSAL, content.slice(0, 40));
    }
  });

  it("is refused without quoting any of its content, even as a cause", () => {
    // Not a key: a stand in for a secret written in another format.
    for (const content of ["zebra-secret zebra-secret", '["zebra-secret",', ""]) {
      const error = refusal(content);

      assert.equal(error.message, KEYPAIR_REFUSAL);
      assert.equal(error.cause, undefined);
    }
  });
});

describe("the network", () => {
  it("is refused when it is mainnet, whatever the deployment says", async () => {
    for (const cluster of ["devnet", "localnet"] as const) {
      const { run, events } = harness({ cluster, genesis: MAINNET_GENESIS_HASH, send: true });

      await assert.rejects(run(), { message: MAINNET_REFUSAL });
      assert.deepEqual(events, ["genesis"], cluster);
    }
  });

  it("must be exactly Devnet behind a devnet deployment", async () => {
    for (const genesis of [TESTNET_GENESIS_HASH, PRIVATE_CHAIN]) {
      const { run, events } = harness({ genesis, send: true });

      await assert.rejects(run(), { message: NOT_DEVNET_REFUSAL });
      assert.deepEqual(events, ["genesis"], genesis);
    }
  });

  it("may not be a public network behind a localnet deployment", async () => {
    for (const genesis of [DEVNET_GENESIS_HASH, TESTNET_GENESIS_HASH]) {
      const { run, events } = harness({ cluster: "localnet", genesis, send: true });

      await assert.rejects(run(), { message: PUBLIC_REFUSAL });
      assert.deepEqual(events, ["genesis"], genesis);
    }
    const local = harness({ cluster: "localnet", genesis: PRIVATE_CHAIN });

    assert.deepEqual(await local.run(), []);
  });

  it("is named by its host only", async () => {
    const { run, lines } = harness();

    await run();

    assert.equal(lines[0], "Network: devnet (node.example:8443)");
    assert.ok(!/path-token|query-token/.test(lines.join("\n")));
  });
});

describe("a dry run", () => {
  it("simulates every independent step, asks nothing and sends nothing", async () => {
    const { run, events, lines } = harness();

    assert.deepEqual(await run(), []);
    assert.deepEqual(events, ["genesis", ...SIMULATIONS]);
    assert.equal(lines.at(-1), DRY_RUN);
  });

  it("simulates only the first of steps that build on each other", async () => {
    const { run, events } = harness({ independent: false });

    await run();

    assert.deepEqual(events, ["genesis", "simulate First"]);
  });
});

describe("sending", () => {
  it("does not ask to confirm what the simulation refuses", async () => {
    const { run, events } = harness({ send: true, refused: "Second" });

    await assert.rejects(run(), { message: "refused by the network" });
    assert.deepEqual(events, ["genesis", "simulate First", "simulate Second"]);
  });

  it("needs a person at a terminal", async () => {
    const { run, events } = harness({ send: true, interactive: false });

    await assert.rejects(run(), { message: NEEDS_PERSON });
    assert.deepEqual(events, ["genesis", ...SIMULATIONS]);
  });

  it("accepts nothing but the name of the cluster", async () => {
    for (const answer of ["", "y", "yes", "localnet", "DEVNET", "devnet please"]) {
      const { run, events, lines } = harness({ send: true, answer });

      assert.deepEqual(await run(), [], answer);
      assert.deepEqual(events, ["genesis", ...SIMULATIONS, QUESTION], answer);
      assert.equal(lines.at(-1), NOT_CONFIRMED, answer);
    }
  });

  it("sends the steps in order once the name is typed", async () => {
    const { run, events } = harness({ send: true, answer: " devnet\n" });

    assert.deepEqual(await run(), [
      "signature of First",
      "signature of Second",
      "signature of Third",
    ]);
    assert.deepEqual(events, [
      "genesis",
      ...SIMULATIONS,
      QUESTION,
      "send First",
      "send Second",
      "send Third",
    ]);
  });

  it("stops at a failed step and keeps the signature that may still land", async () => {
    const failure = new SendFailure("block height exceeded", "signature-in-flight");
    const { run, events, lines } = harness({ send: true, broken: { step: "Second", failure } });

    await assert.rejects(run(), (error) => error === failure);
    assert.deepEqual(events.slice(-2), ["send First", "send Second"]);
    assert.ok(lines.includes("This transaction may still go through: signature-in-flight"));
    assert.ok(lines.includes('Stopped at "Second". 1 transaction(s) before it are on chain.'));
  });

  it("announces no pending transaction when nothing is left to follow", async () => {
    const failure = new SendFailure("refused by the program", null);
    const { run, events, lines } = harness({ send: true, broken: { step: "First", failure } });

    await assert.rejects(run(), (error) => error === failure);
    assert.deepEqual(events.slice(-1), ["send First"]);
    assert.ok(!lines.some((line) => line.includes("may still go through")));
    assert.ok(lines.includes('Stopped at "First". 0 transaction(s) before it are on chain.'));
  });
});
