// Move SOL from member 1 to the vault or the keeper.
// Usage: pnpm fund --to vault|keeper --sol 0.11 [--yes]   (simulate only without --yes)
import { Connection, LAMPORTS_PER_SOL, PublicKey, SystemProgram } from "@solana/web3.js";
import { RPC_URL, env, getVaultPda, list, loadKeeperKeypair, loadKeypair } from "@cairn/lib";
import { simulateOrSend } from "./lib-send.js";

const args = process.argv.slice(2);
const to = args[args.indexOf("--to") + 1];
const sol = Number(args[args.indexOf("--sol") + 1]);
if (!(sol > 0)) throw new Error("--sol <amount> required");
const c = new Connection(RPC_URL(), "confirmed");
const member = loadKeypair(list("MEMBER_KEYPAIRS")[0]!);
const dest: PublicKey =
  to === "vault" ? getVaultPda(new PublicKey(env("MULTISIG_PDA")), Number(env("VAULT_INDEX", "0")))
  : to === "keeper" ? loadKeeperKeypair().publicKey
  : (() => { throw new Error("--to vault|keeper required"); })();

const bal = async (k: PublicKey) => (await c.getBalance(k)) / LAMPORTS_PER_SOL;
console.log(`From member 1 ${member.publicKey.toBase58()}  ${await bal(member.publicKey)} SOL`);
console.log(`To   ${to.padEnd(8)} ${dest.toBase58()}  ${await bal(dest)} SOL`);
console.log(`Amount ${sol} SOL`);
await simulateOrSend(c, [member], [SystemProgram.transfer({ fromPubkey: member.publicKey, toPubkey: dest, lamports: Math.round(sol * LAMPORTS_PER_SOL) })], args.includes("--yes"), `fund ${to}`);
if (args.includes("--yes")) console.log(`${to} now ${await bal(dest)} SOL; member 1 ${await bal(member.publicKey)} SOL`);
