// Shared: simulate (default) or send a legacy tx signed by local keys.
import { Connection, Keypair, Transaction, TransactionInstruction, sendAndConfirmTransaction } from "@solana/web3.js";

export const simulateOrSend = async (c: Connection, signers: Keypair[], ixs: TransactionInstruction[], send: boolean, label: string) => {
  const tx = new Transaction().add(...ixs);
  tx.feePayer = signers[0]!.publicKey;
  tx.recentBlockhash = (await c.getLatestBlockhash()).blockhash;
  if (!send) {
    tx.sign(...signers);
    const sim = await c.simulateTransaction(tx);
    console.log(`[simulate] ${label}: ${sim.value.err ? `ERROR ${JSON.stringify(sim.value.err)}` : "OK"}`);
    if (sim.value.err) console.log((sim.value.logs ?? []).slice(-8).join("\n"));
    return null;
  }
  const sig = await sendAndConfirmTransaction(c, tx, signers, { commitment: "confirmed" });
  console.log(`[sent] ${label}: https://solscan.io/tx/${sig}`);
  return sig;
};
