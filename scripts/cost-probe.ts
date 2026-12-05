// Read-only: simulate registration + multisig rent to learn the minimum SOL needed for G0.
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, Transaction } from "@solana/web3.js";
import { RPC_URL, getMultisigPda, getSquadsTreasury, getVaultPda, phoenix, toWeb3Ix } from "@cairn/lib";

const c = new Connection(RPC_URL(), "confirmed");
const rich = await getSquadsTreasury(c); // any funded system account works for a sigVerify:false simulation
console.log("sim fee payer", rich.toBase58(), (await c.getBalance(rich)) / LAMPORTS_PER_SOL, "SOL");
const vault = getVaultPda(getMultisigPda(Keypair.generate().publicKey), 0);
const built = await phoenix().api.exchange().buildRegisterIxs({ traderAuthority: vault.toBase58(), txFeePayer: rich.toBase58() });
const { blockhash } = await c.getLatestBlockhash();
const tx = new Transaction({ feePayer: rich, recentBlockhash: blockhash }).add(...built.instructions.map(toWeb3Ix));
const before = await c.getBalance(rich);
// Use raw RPC to pass sigVerify:false + accounts
const wire = tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
const res = await fetch(RPC_URL(), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({
  jsonrpc: "2.0", id: 1, method: "simulateTransaction",
  params: [wire, { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true, accounts: { encoding: "base64", addresses: [rich.toBase58()] } }],
}) }).then((r) => r.json()) as any;
const v = res.result?.value;
if (!v) { console.log(JSON.stringify(res)); process.exit(1); }
console.log("sim err", JSON.stringify(v.err));
console.log((v.logs ?? []).slice(-6).join("\n"));
const after = v.accounts?.[0]?.lamports;
console.log(`\nRegistration costs fee payer: ${(before - after) / LAMPORTS_PER_SOL} SOL (rent + fee)`);
const msRent = await c.getMinimumBalanceForRentExemption(8 + 32 + 32 + 2 + 4 + 8 + 8 + 1 + 1 + 32 + 1 + 4 + 3 * 33 + 64);
console.log(`Multisig account rent (3 members, approx): ${msRent / LAMPORTS_PER_SOL} SOL`);
process.exit(0);
