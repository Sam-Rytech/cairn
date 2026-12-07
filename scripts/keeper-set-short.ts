// Bring the vault's short to an exact size with ONE keeper market order.
// Usage: pnpm keeper:set-short --to 0.1 [--yes]   (simulate only without --yes)
// Reads the live position first and refuses if it can't read the size.
import { Connection, PublicKey } from "@solana/web3.js";
import { RPC_URL, buildKeeperMarketOrderIx, env, formatSol, getVaultPda, loadKeeperKeypair, readHedgeState } from "@cairn/lib";
import { simulateOrSend } from "./lib-send.js";

const args = process.argv.slice(2);
const target = Number(args[args.indexOf("--to") + 1]);
if (!(target >= 0)) throw new Error("--to <SOL> required (0 closes the short)");
const c = new Connection(RPC_URL(), "confirmed");
const vault = getVaultPda(new PublicKey(env("MULTISIG_PDA")), 0);
const keeper = loadKeeperKeypair();

const st = await readHedgeState(vault);
const diff = target - st.shortSol; // > 0: short more; < 0: buy back
console.log(`Vault ${vault.toBase58()}  collateral ${st.protectedSol} SOL  short now ${st.shortSol} SOL  entry $${st.entryPriceUsd}`);
if (Math.abs(diff) < 0.005) { console.log(`Already at ${target} SOL. Nothing to do.`); process.exit(0); }
const side = diff > 0 ? "short" : "cover";
const size = formatSol(Math.abs(diff));
console.log(`Order: ${side === "cover" ? "BUY back" : "SELL (short)"} ${size} SOL → short becomes ${target} SOL`);
const ix = await buildKeeperMarketOrderIx({ vault, keeper: keeper.publicKey, side, baseUnits: size });
await simulateOrSend(c, [keeper], [ix], args.includes("--yes"), `keeper ${side} ${size} SOL`);
if (args.includes("--yes")) {
  const after = await readHedgeState(vault);
  console.log(`Short now ${after.shortSol} SOL`);
}
