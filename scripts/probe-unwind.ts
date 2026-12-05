// 2.5 (offline): do the unwind proposals fit in one Solana transaction?
//   Stop     = DelegateTrader(back to vault) + vault-signed market buy of the short
//   Withdraw = WithdrawNativeSol(protected SOL → vault)
// Also prints who signs each instruction and the plain-words summary members see.
import { Connection, Keypair, PublicKey, TransactionInstruction } from "@solana/web3.js";
import {
  RPC_URL, SOLANA_TX_LIMIT, approximateExecuteIx, buildDelegateTraderIx, buildMarketOrderIx, buildProposeIxs,
  buildUsdcDepositIxs, buildVaultWithdrawNativeSolIx, describeInstructions, env, getMultisigPda, getVaultPda, legacyTxSize, list, loadKeypair,
} from "@cairn/lib";

const c = new Connection(RPC_URL(), "confirmed");
const member = loadKeypair(list("MEMBER_KEYPAIRS")[0]!).publicKey;
const keeper = loadKeypair(env("KEEPER_KEYPAIR")).publicKey;
const multisigPda = process.env.MULTISIG_PDA ? new PublicKey(process.env.MULTISIG_PDA) : getMultisigPda(Keypair.generate().publicKey);
const vault = getVaultPda(multisigPda, 0);
const { blockhash } = await c.getLatestBlockhash();

const signers = (ixs: TransactionInstruction[]) =>
  ixs.map((ix) => ix.keys.filter((k) => k.isSigner).map((k) => (k.pubkey.equals(vault) ? "VAULT" : k.pubkey.equals(keeper) ? "KEEPER" : k.pubkey.toBase58())).join(","));

const report = (label: string, inner: TransactionInstruction[]) => {
  const idx = 1n;
  const propose = legacyTxSize(member, buildProposeIxs({ multisigPda, vaultPda: vault, transactionIndex: idx, creator: member, innerIxs: inner, recentBlockhash: blockhash }), blockhash);
  const execute = legacyTxSize(member, [approximateExecuteIx({ multisigPda, vaultPda: vault, transactionIndex: idx, member, innerIxs: inner })], blockhash);
  const ok = (n: number) => (n <= SOLANA_TX_LIMIT ? "fits" : "TOO BIG");
  console.log(`\n${label}`);
  console.log(`  signers per ix: ${signers(inner).join(" | ")}`);
  console.log(`  propose tx (create + proposal + approve): ${propose} B  ${ok(propose)}`);
  console.log(`  execute tx (approx):                      ${execute} B  ${ok(execute)}`);
  for (const l of describeInstructions(inner, { vault, keeper })) console.log(`  ${l.risky ? "!" : "·"} ${l.text}`);
  return propose <= SOLANA_TX_LIMIT && execute <= SOLANA_TX_LIMIT;
};

const revoke = await buildDelegateTraderIx(vault, vault);
const close = await buildMarketOrderIx({ vault, signer: vault, side: "cover", baseUnits: "12.34" });
const withdraw = await buildVaultWithdrawNativeSolIx(vault, 12_340_000_000n);

const stopFits = report("STOP: revoke keeper + buy back 12.34 SOL short", [revoke, close]);
const withdrawFits = report("WITHDRAW: 12.34 SOL from Phoenix to the vault", [withdraw]);
const topupFits = report("DEBT GUARD: top up 25 USDC from the vault into Phoenix", await buildUsdcDepositIxs(vault, 25_000_000n));
const allFits = report("(for reference) all three in one proposal", [revoke, close, withdraw]);
console.log(`\nVerdict: stop ${stopFits ? "fits" : "too big"}, withdraw ${withdrawFits ? "fits" : "too big"}, top-up ${topupFits ? "fits" : "too big"}, all-in-one ${allFits ? "fits" : "too big"}.`);
process.exit(0);
