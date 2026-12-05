// Day 0 · 0.4 — create a Squads v4 multisig on MAINNET and fund its vault.
// Usage: pnpm multisig:create [--fund <SOL>] [--yes]   (no --fund needed for G0)
import { Connection, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { RPC_URL, createMultisig, env, getSquadsCreationFeeLamports, list, loadKeypair } from "@cairn/lib";

const args = process.argv.slice(2);
const fi = args.indexOf("--fund");
const fundSol = fi >= 0 ? Number(args[fi + 1]) || 0 : 0; // G0 needs no vault funding
const yes = args.includes("--yes");

const connection = new Connection(RPC_URL(), "confirmed");
const local = list("MEMBER_KEYPAIRS").map(loadKeypair);
const extra = list("EXTRA_MEMBERS").map((k) => new PublicKey(k));
const creator = local[0];
if (!creator) throw new Error("MEMBER_KEYPAIRS is empty — run pnpm keys:new first");
const members = [...local.map((k) => k.publicKey), ...extra];
const threshold = Number(env("THRESHOLD", "2"));

const fee = await getSquadsCreationFeeLamports(connection);
const balance = await connection.getBalance(creator.publicKey);
console.log(`RPC           ${RPC_URL().replace(/api-key=[^&]+/, "api-key=***")}`);
console.log(`Creator       ${creator.publicKey.toBase58()}  balance ${balance / LAMPORTS_PER_SOL} SOL`);
console.log(`Members (${members.length}) ${members.map((m) => m.toBase58()).join("\n              ")}`);
console.log(`Threshold     ${threshold}-of-${members.length}`);
console.log(`Squads fee    ${Number(fee) / LAMPORTS_PER_SOL} SOL; vault funding ${fundSol} SOL`);
if (!yes) {
  console.log("\nDry run. Re-run with --yes to spend real SOL on mainnet.");
  process.exit(0);
}

const { signature, multisigPda, vaultPda } = await createMultisig({ connection, creator, members, threshold });
console.log(`\nMultisig created  ${signature}`);
console.log(`MULTISIG_PDA=${multisigPda.toBase58()}`);
console.log(`Vault PDA (0)     ${vaultPda.toBase58()}`);

if (fundSol > 0) {
const fundSig = await sendAndConfirmTransaction(
  connection,
  new Transaction().add(SystemProgram.transfer({ fromPubkey: creator.publicKey, toPubkey: vaultPda, lamports: Math.round(fundSol * LAMPORTS_PER_SOL) })),
  [creator]
);
console.log(`Vault funded      ${fundSig}`);
}
console.log(`\nAdd MULTISIG_PDA=${multisigPda.toBase58()} to .env, then run pnpm vault:register`);
