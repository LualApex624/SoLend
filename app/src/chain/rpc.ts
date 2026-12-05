// A public node answers HTTP 429 to requests beyond its rate limit, without processing
// them, so asking again is safe. A signed transaction keeps its signature and can be
// applied only once. Any other failure may follow processing and is left to the caller.
import {
  createDefaultRpcTransport,
  createSolanaRpcFromTransport,
  isSolanaError,
  SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR,
  type RpcTransport,
} from "@solana/kit";

/** Before each new attempt. Together they outlast the ten second window of public nodes. */
const WAITS_MS = [500, 1_000, 2_000, 4_000, 8_000];
const LONGEST_WAIT_MS = 10_000;

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** How long to wait before asking again, or null when the failure has to be reported. */
function waitBefore(error: unknown, attempt: number): number | null {
  if (!isSolanaError(error, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR)) return null;
  const planned = WAITS_MS[attempt];
  if (error.context.statusCode !== 429 || planned === undefined) return null;
  const askedByNode = Number(error.context.headers?.get("retry-after")) * 1_000;
  return Math.min(LONGEST_WAIT_MS, Math.max(planned, askedByNode || 0));
}

export function patient(transport: RpcTransport, wait = sleep): RpcTransport {
  return async <TResponse>(request: Parameters<RpcTransport>[0]) => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await transport<TResponse>(request);
      } catch (error) {
        const ms = waitBefore(error, attempt);
        if (ms === null || request.signal?.aborted) throw error;
        await wait(ms);
        request.signal?.throwIfAborted();
      }
    }
  };
}

/** An RPC client that waits out the rate limit of the node. */
export const createRpc = (url: string) =>
  createSolanaRpcFromTransport(patient(createDefaultRpcTransport({ url })));
