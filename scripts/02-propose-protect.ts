// Day 1 · 1.1 — member 1 proposes (and approves) ONE vault transaction:
// deposit native SOL into the vault's Phoenix account + DelegateTrader(keeper).
// Usage: pnpm propose:protect [--sol 0.1] [--yes]     (default: simulate only)
import { Connection, PublicKey } from "@solana/web3.js";
import {
  RPC_URL, buildDelegateTraderIx, buildNativeSolDepositIxs, buildProposeIxs, env, getVaultPda, list, loadKeypair,
  nextTransactionIndex, solToLamports,
} from "@cairn/lib";
import { simulateOrSend } from "./lib-send.js";

const args = process.argv.slice(2);
const sol = Number(args[args.indexOf("--sol") + 1]) || 0.1;
const c = new Connection(RPC_URL(), "confirmed");
const multisigPda = new PublicKey(env("MULTISIG_PDA"));
const vault = getVaultPda(multisigPda, 0);
const member = loadKeypair(list("MEMBER_KEYPAIRS")[0]!);
const keeper = loadKeypair(env("KEEPER_KEYPAIR")).publicKey;

const vaultSol = (await c.getBalance(vault)) / 1e9;
if (vaultSol < sol + 0.01) throw new Error(`Vault has ${vaultSol} SOL; needs ${sol} + ~0.01 for Phoenix rent. Fund it first.`);
const index = await nextTransactionIndex(c, multisigPda);
const { ixs: deposit } = await buildNativeSolDepositIxs(vault, solToLamports(sol));
const delegate = await buildDelegateTraderIx(vault, keeper);
console.log(`Proposal #${index}: deposit ${sol} SOL to Phoenix + delegate trading to keeper ${keeper.toBase58()}`);
const { blockhash } = await c.getLatestBlockhash();
const ixs = buildProposeIxs({ multisigPda, vaultPda: vault, transactionIndex: index, creator: member.publicKey, innerIxs: [...deposit, delegate], recentBlockhash: blockhash, memo: "Cairn: protect" });
await simulateOrSend(c, [member], ixs, args.includes("--yes"), `propose #${index}`);
console.log(`Next: pnpm approve:execute --index ${index} --yes`);
