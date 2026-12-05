// Day 1 · 1.4 — prove the keeper CANNOT withdraw the vault's SOL from Phoenix.
// Default: simulate (no SOL needed). --yes: send it for real so the failed tx
// is on-chain for the demo (costs the keeper ~0.000005 SOL in fees).
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import {
  RPC_URL, buildKeeperWithdrawAttemptIx, env, getMultisigPda, getSquadsTreasury, getVaultPda, loadKeypair, readHedgeState, simulateUnsigned,
} from "@cairn/lib";
import { simulateOrSend } from "./lib-send.js";

const c = new Connection(RPC_URL(), "confirmed");
const keeper = loadKeypair(env("KEEPER_KEYPAIR"));
const vault = process.env.MULTISIG_PDA
  ? getVaultPda(new PublicKey(process.env.MULTISIG_PDA), 0)
  : getVaultPda(getMultisigPda(Keypair.generate().publicKey), 0);
const state = await readHedgeState(vault);
if (!state.registered) console.log("NOTE: vault not registered yet, so the failure below is not the meaningful one. Re-run after G1.");

const ix = await buildKeeperWithdrawAttemptIx(vault, keeper.publicKey, 10_000_000n);
console.log(`Keeper ${keeper.publicKey.toBase58()} tries to withdraw 0.01 SOL of vault ${vault.toBase58()}'s Phoenix collateral to itself`);
if (process.argv.includes("--yes")) {
  try { await simulateOrSend(c, [keeper], [ix], true, "keeper withdraw attempt"); console.log("!!! WITHDRAW SUCCEEDED — STOP, SECURITY MODEL BROKEN"); process.exit(2); }
  catch (e) { console.log(`Rejected on-chain as expected:\n${String(e).slice(0, 600)}`); }
} else {
  const sim = await simulateUnsigned(c, await getSquadsTreasury(c), [ix]);
  console.log(sim.err ? `Rejected as expected: ${JSON.stringify(sim.err)}` : "!!! SIMULATION SUCCEEDED — security model broken");
  console.log(sim.logs.slice(-6).join("\n"));
}
process.exit(0);
