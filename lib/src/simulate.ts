import { Connection, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { RPC_URL } from "./env";

export interface SimResult { err: unknown; logs: string[]; accounts: ({ lamports: number } | null)[] }

/**
 * Simulate without signatures (sigVerify off). `feePayer` must hold SOL; any
 * funded system account works, which lets us test before our keys are funded.
 */
export const simulateUnsigned = async (connection: Connection, feePayer: PublicKey, ixs: TransactionInstruction[], watch: PublicKey[] = []): Promise<SimResult> => {
  const { blockhash } = await connection.getLatestBlockhash();
  const wire = new Transaction({ feePayer, recentBlockhash: blockhash }).add(...ixs)
    .serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
  const res = (await fetch(RPC_URL(), {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "simulateTransaction", params: [wire, {
      encoding: "base64", sigVerify: false, replaceRecentBlockhash: true,
      accounts: { encoding: "base64", addresses: watch.map((p) => p.toBase58()) },
    }] }),
  }).then((r) => r.json())) as { result?: { value: SimResult }; error?: unknown };
  if (!res.result) throw new Error(JSON.stringify(res.error));
  return { ...res.result.value, logs: res.result.value.logs ?? [] };
};
