// One keeper tick from the command line. Usage: pnpm keeper:tick [--yes]
import { Connection, PublicKey } from "@solana/web3.js";
import { RPC_URL, env, getVaultPda, loadKeypair } from "@cairn/lib";
import { runTick } from "./tickCore.js";

const ev = await runTick({
  connection: new Connection(RPC_URL(), "confirmed"),
  vault: getVaultPda(new PublicKey(env("MULTISIG_PDA")), 0),
  keeper: loadKeypair(env("KEEPER_KEYPAIR")),
  live: process.argv.includes("--yes"),
});
console.log(JSON.stringify(ev, null, 2));
process.exit(ev.ok ? 0 : 1);
