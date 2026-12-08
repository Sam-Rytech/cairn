// Day 1 · 1.1 — member 2 approves proposal N, then member 1 executes it (vault signs).
// Usage: pnpm approve:execute --index N [--yes]
import { Connection, PublicKey } from "@solana/web3.js";
import { RPC_URL, buildApproveIx, buildExecuteIx, env, executeComputeLimitIx, list, loadKeypair } from "@cairn/lib";
import { simulateOrSend } from "./lib-send.js";

const args = process.argv.slice(2);
const index = BigInt(args[args.indexOf("--index") + 1] ?? "0");
if (index <= 0n) throw new Error("--index N required");
const send = args.includes("--yes");
const c = new Connection(RPC_URL(), "confirmed");
const multisigPda = new PublicKey(env("MULTISIG_PDA"));
const [m1, m2] = list("MEMBER_KEYPAIRS").map(loadKeypair);
if (!m1 || !m2) throw new Error("need two local member keys");

// Member 1 pays the fee (member 2 holds no SOL); member 2 signs as the approver.
await simulateOrSend(c, [m1, m2], [buildApproveIx(multisigPda, index, m2.publicKey)], send, `approve #${index} by member 2`);
if (!send) { console.log("Execute can only be simulated after the approval lands. Re-run with --yes."); process.exit(0); }
const { instruction, lookupTableAccounts } = await buildExecuteIx(c, multisigPda, index, m1.publicKey);
if (lookupTableAccounts.length) throw new Error("vault tx uses lookup tables; switch to a v0 transaction");
await simulateOrSend(c, [m1], [executeComputeLimitIx(), instruction], true, `execute #${index}`);
