// Test funds and test prices for the localnet app. Listens on this machine only and
// answers the app's own origins only.
import { createServer, type IncomingMessage, type Server } from "node:http";

import { isAddress } from "@solana/kit";

import type { Localnet } from "./network.ts";

const ORIGINS = [5173, 4173].flatMap((port) => [`http://localhost:${port}`, `http://127.0.0.1:${port}`]);
const MAX_BODY = 1_000;

export function startFaucet(localnet: Localnet, port: number): Promise<Server> {
  // Transactions of the same signer go one at a time.
  let queue: Promise<unknown> = Promise.resolve();
  const inOrder = (task: () => Promise<void>) => {
    const next = queue.then(task);
    queue = next.catch(() => undefined);
    return next;
  };

  const server = createServer(async (request, response) => {
    const origin = request.headers.origin ?? "";
    if (!ORIGINS.includes(origin)) {
      response.writeHead(403).end();
      return;
    }
    response.setHeader("access-control-allow-origin", origin);
    response.setHeader("access-control-allow-headers", "content-type");
    if (request.method === "OPTIONS") {
      response.writeHead(204).end();
      return;
    }
    try {
      const body = await readJson(request);
      if (request.method === "POST" && request.url === "/fund") {
        const owner = body.address;
        if (typeof owner !== "string" || !isAddress(owner)) throw new Error("Invalid address.");
        await inOrder(() => localnet.fund(owner));
      } else if (request.method === "POST" && request.url === "/price") {
        await inOrder(() => localnet.setPrice(String(body.symbol), Number(body.usd)));
      } else {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(204).end();
    } catch (error) {
      response.writeHead(400, { "content-type": "text/plain" });
      response.end(error instanceof Error ? error.message : "Request failed.");
    }
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

async function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  let text = "";
  for await (const chunk of request) {
    text += chunk;
    if (text.length > MAX_BODY) throw new Error("Request too large.");
  }
  const parsed: unknown = JSON.parse(text || "{}");
  if (typeof parsed !== "object" || parsed === null) throw new Error("Invalid request.");
  return parsed as Record<string, unknown>;
}
