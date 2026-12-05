// U1 (offline): does deposit + DelegateTrader fit in one Squads proposal?
// Also exercises the real Rise builders for deposit, delegate and keeper orders.
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import {
  RPC_URL, SOLANA_TX_LIMIT, approximateExecuteIx, buildDelegateTraderIx, buildKeeperMarketOrderIx,
  buildNativeSolDepositIxs, buildProposeIxs, env, getMultisigPda, getVaultPda, legacyTxSize, list, loadKeypair, solToLamports,
} from "@cairn/lib";

const c = new Connection(RPC_URL(), "confirmed");
const member = loadKeypair(list("MEMBER_KEYPAIRS")[0]!).publicKey;
const keeper = loadKeypair(env("KEEPER_KEYPAIR")).publicKey;
const multisigPda = process.env.MULTISIG_PDA ? new PublicKey(process.env.MULTISIG_PDA) : getMultisigPda(Keypair.generate().publicKey);
const vault = getVaultPda(multisigPda, 0);
const { blockhash } = await c.getLatestBlockhash();

const dep = await buildNativeSolDepositIxs(vault, solToLamports(0.1));
const del = await buildDelegateTraderIx(vault, keeper);
const show = (name: string, ixs: { programId: PublicKey; keys: { pubkey: PublicKey; isSigner: boolean; isWritable: boolean }[]; data: Buffer }[]) => {
  console.log(`\n${name}`);
  for (const ix of ixs) {
    console.log(`  program ${ix.programId.toBase58()}  data ${ix.data.length}B  accounts ${ix.keys.length}`);
    for (const k of ix.keys) if (k.isSigner) console.log(`    signer ${k.pubkey.toBase58()}${k.pubkey.equals(vault) ? " (VAULT)" : k.pubkey.equals(keeper) ? " (KEEPER)" : ""}`);
  }
};
show("Native SOL deposit (vault signs)", dep.ixs);
show("DelegateTrader (vault signs)", [del]);

const report = (label: string, inner: typeof dep.ixs) => {
  const idx = 1n;
  const propose = legacyTxSize(member, buildProposeIxs({ multisigPda, vaultPda: vault, transactionIndex: idx, creator: member, innerIxs: inner, recentBlockhash: blockhash }), blockhash);
  const execute = legacyTxSize(member, [approximateExecuteIx({ multisigPda, vaultPda: vault, transactionIndex: idx, member, innerIxs: inner })], blockhash);
  const ok = (n: number) => (n <= SOLANA_TX_LIMIT ? "fits" : "TOO BIG");
  console.log(`\n${label}\n  propose tx (create + proposal + approve): ${propose} B  ${ok(propose)}\n  execute tx (approx):                      ${execute} B  ${ok(execute)}`);
  return propose <= SOLANA_TX_LIMIT && execute <= SOLANA_TX_LIMIT;
};
const one = report("ONE proposal: deposit + delegate", [...dep.ixs, del]);
report("Fallback A: deposit only", dep.ixs);
report("Fallback B: delegate only", [del]);
console.log(`\nU1 verdict: ${one ? "deposit + DelegateTrader fit in one proposal" : "split into two proposals (or use a buffer)"}`);

const order = await buildKeeperMarketOrderIx({ vault, keeper, side: "short", baseUnits: "0.1" });
show("Keeper market order (0.1 SOL short)", [order]);
const orderSize = legacyTxSize(keeper, [order], blockhash);
console.log(`  keeper order tx: ${orderSize} B  ${orderSize <= SOLANA_TX_LIMIT ? "fits" : "TOO BIG"}`);
const keeperSigns = order.keys.some((k) => k.isSigner && k.pubkey.equals(keeper));
const vaultSigns = order.keys.some((k) => k.isSigner && k.pubkey.equals(vault));
console.log(`  keeper signs: ${keeperSigns}, vault signs: ${vaultSigns}`);
process.exit(0);
