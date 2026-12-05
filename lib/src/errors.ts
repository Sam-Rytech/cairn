// Turn the failures people can act on into plain words. Anything unexpected is
// left as-is (callers add their own generic sentence and log the original).

export type Source = "solana" | "phoenix";

/** A read failed because Solana RPC or Phoenix's API didn't answer properly. */
export class SourceError extends Error {
  constructor(readonly source: Source, readonly original: unknown) {
    super(`${source}: ${original instanceof Error ? original.message : String(original)}`);
  }
}

/** Tag a failing read with where it came from; already-classified errors pass through. */
export const fromSource = <T>(source: Source, p: Promise<T>, passThrough: (e: unknown) => boolean = () => false): Promise<T> =>
  p.catch((e) => { throw e instanceof SourceError || passThrough(e) ? e : new SourceError(source, e); });

export const SOURCE_DOWN: Record<Source, string> = {
  solana: "The Solana RPC isn't answering right now.",
  phoenix: "Phoenix's data service isn't answering right now.",
};

const NETWORK = /fetch failed|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket hang up|timed? ?out|aborted|\b(429|502|503|504)\b|Too Many Requests|Service Unavailable/i;
const NO_SOL = /insufficient (funds|lamports)|no record of a prior credit|debit an account|InsufficientFundsForRent|insufficient funds for rent/i;
const EXPIRED = /blockhash not found|block height exceeded|TransactionExpired|has expired/i;

export type ChainErrorKind = "no_sol" | "expired" | "network" | "other";

export const classifyChainError = (msg: string): ChainErrorKind =>
  NO_SOL.test(msg) ? "no_sol" : EXPIRED.test(msg) ? "expired" : NETWORK.test(msg) ? "network" : "other";

/** Plain-words reason for a failed send, written for the wallet holder. */
export const explainSendError = (msg: string): string | null => {
  switch (classifyChainError(msg)) {
    case "no_sol": return "Your wallet doesn't have enough SOL to pay the network fee and rent for this step. Add a little SOL and try again.";
    case "expired": return "The transaction expired before it reached Solana (they're only valid for about a minute). Prepare it again and sign.";
    case "network": return "Solana didn't answer in time. Nothing was charged if it didn't land; check Solscan, then try again.";
    default: return null;
  }
};

/** Plain-words reason for a failed keeper tick, written for members. */
export const explainKeeperError = (msg: string): string =>
  classifyChainError(msg) === "no_sol"
    ? "The keeper key is out of SOL for transaction fees. Send it about 0.01 SOL."
    : classifyChainError(msg) === "network"
      ? "Solana or Phoenix didn't answer. It will try again next minute."
      : msg;
