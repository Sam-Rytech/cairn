// Dev helper: find a real Squads v4 multisig on mainnet to exercise the app's live path.
import { Connection } from "@solana/web3.js";
import { RPC_URL, SQUADS_PROGRAM_ID, fetchMultisig } from "@cairn/lib";

const c = new Connection(RPC_URL(), "confirmed");
const sigs = await c.getSignaturesForAddress(SQUADS_PROGRAM_ID, { limit: 8 });
for (const s of sigs) {
  const tx = await c.getTransaction(s.signature, { maxSupportedTransactionVersion: 0 });
  const keys = tx?.transaction.message.getAccountKeys({ accountKeysFromLookups: tx.meta?.loadedAddresses }).staticAccountKeys ?? [];
  for (const k of keys) {
    try { const ms = await fetchMultisig(c, k); console.log(k.toBase58(), `${ms.threshold}-of-${ms.members.length}`); process.exit(0); } catch {}
  }
}
console.log("none found");
