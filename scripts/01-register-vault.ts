// Day 0 · 0.5 — GATE G0: register the Squads vault PDA as a Phoenix trader.
// The first member key pays the fee; the vault (off-curve PDA) should not need to sign.
// Usage: pnpm vault:register [--yes]   (dry run without --yes)
import { Connection, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { RPC_URL, env, getTraderState, getVaultPda, list, loadKeypair, registerTrader } from "@cairn/lib";

const connection = new Connection(RPC_URL(), "confirmed");
const multisigPda = new PublicKey(env("MULTISIG_PDA"));
const vault = getVaultPda(multisigPda, Number(env("VAULT_INDEX", "0")));
const feePayer = loadKeypair(list("MEMBER_KEYPAIRS")[0]!);

console.log(`Vault (trader authority) ${vault.toBase58()}  on-curve: ${PublicKey.isOnCurve(vault.toBytes())}`);
console.log(`Fee payer                ${feePayer.publicKey.toBase58()}  ${(await connection.getBalance(feePayer.publicKey)) / LAMPORTS_PER_SOL} SOL`);

const before = await getTraderState(vault);
if (before.snapshot.subaccounts.length > 0) {
  console.log("Vault is already a Phoenix trader. G0 ✅");
  process.exit(0);
}

if (!process.argv.includes("--yes")) {
  console.log("\nDry run: nothing sent. Re-run with --yes to register on mainnet (~0.028 SOL).");
  process.exit(0);
}

const res = await registerTrader({ connection, authority: vault, feePayer });
console.log(`\nRegistered. signature ${res.signature}`);
console.log(`Trader PDA ${res.traderPda}`);
console.log(`https://solscan.io/tx/${res.signature}`);

await connection.confirmTransaction(res.signature, "confirmed");
const after = await getTraderState(vault);
console.log(`Subaccounts now: ${after.snapshot.subaccounts.length}  → G0 ${after.snapshot.subaccounts.length ? "✅" : "⏳ (re-run pnpm vault:status in a few seconds)"}`);
