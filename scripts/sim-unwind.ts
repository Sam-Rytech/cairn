// Dry run of "stop protection" and "withdraw" against the LIVE mainnet position. Sends nothing.
// simulateTransaction with sigVerify off lets the vault "sign" the same inner instructions a
// Squads execute would; replaceRecentBlockhash keeps it fresh. Reports err, compute units, logs.
//   pnpm --filter @cairn/scripts exec tsx sim-unwind.ts
import { ComputeBudgetProgram, Connection, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import {
  RPC_URL, SOLANA_TX_LIMIT, approximateExecuteIx, buildProposeIxs, buildStopInner, buildVaultWithdrawNativeSolIx, env,
  executeComputeLimitIx, fetchMultisig, getVaultPda, legacyTxSize, readHedgeState,
} from "@cairn/lib";

const c = new Connection(RPC_URL(), "confirmed");
const multisigPda = new PublicKey(env("MULTISIG_PDA"));
const vault = getVaultPda(multisigPda, 0);
const ms = await fetchMultisig(c, multisigPda);
const payer = ms.members[0]!.key; // only used as the fee payer of a simulation

type Sim = { err: unknown; logs: string[] | null; unitsConsumed?: number; accounts?: ({ lamports: number } | null)[] | null };
const simulate = async (label: string, ixs: TransactionInstruction[], cuLimit = 1_400_000): Promise<Sim> => {
  const { blockhash } = await c.getLatestBlockhash();
  const tx = new Transaction({ feePayer: payer, recentBlockhash: blockhash })
    .add(ComputeBudgetProgram.setComputeUnitLimit({ units: cuLimit }), ...ixs);
  const wire = tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
  const r = (await fetch(RPC_URL(), {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "simulateTransaction", params: [wire, {
      encoding: "base64", sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed",
      accounts: { encoding: "base64", addresses: [vault.toBase58()] },
    }] }),
  }).then((x) => x.json())) as { result?: { value: Sim }; error?: unknown };
  if (!r.result) throw new Error(JSON.stringify(r.error));
  const v = r.result.value;
  console.log(`\n=== ${label}\n  result: ${v.err ? "FAIL " + JSON.stringify(v.err) : "OK"} · compute units: ${v.unitsConsumed}`);
  if (v.accounts?.[0]) console.log(`  vault SOL after: ${(v.accounts[0].lamports / 1e9).toFixed(6)}`);
  const logs = v.logs ?? [];
  const keep = logs.filter((l) => /consumed|failed|Error|error|invoke \[|success|Program log/.test(l));
  if (process.env.VERBOSE || v.err) console.log(keep.slice(-40).map((l) => "    " + l).join("\n"));
  return v;
};

const state = await readHedgeState(vault);
console.log(`live state: short ${state.shortSol} SOL · protected ${state.protectedSol} SOL · quote ${state.quoteCollateralUsd} USD`);
console.log(`vault SOL now: ${((await c.getBalance(vault)) / 1e9).toFixed(6)}`);

const { inner: stop, delegated } = await buildStopInner(c, vault);
console.log(`stop builds ${stop.length} instructions (delegated: ${delegated})`);
const lamports = BigInt(Math.floor(state.protectedSol * 1e9 + 1e-6));
const withdraw = await buildVaultWithdrawNativeSolIx(vault, lamports);

// Sizes of the real transactions members would send (propose+approve, and execute with its compute limit).
const { blockhash } = await c.getLatestBlockhash();
const nextIdx = BigInt(ms.transactionIndex.toString()) + 1n;
for (const [label, inner] of [["stop", stop], ["withdraw", [withdraw]]] as const) {
  const propose = legacyTxSize(payer, buildProposeIxs({ multisigPda, vaultPda: vault, transactionIndex: nextIdx, creator: payer, innerIxs: [...inner], recentBlockhash: blockhash, memo: `Cairn: ${label}` }), blockhash);
  const execute = legacyTxSize(payer, [executeComputeLimitIx(), approximateExecuteIx({ multisigPda, vaultPda: vault, transactionIndex: nextIdx, member: payer, innerIxs: [...inner] })], blockhash);
  console.log(`size ${label}: propose ${propose} B, execute ${execute} B (limit ${SOLANA_TX_LIMIT}) ${propose <= SOLANA_TX_LIMIT && execute <= SOLANA_TX_LIMIT ? "fits" : "TOO BIG"}`);
}

// The propose transaction itself, as member 1 would send it (vault tx + proposal + approval).
const proposeSim = async (label: string, inner: TransactionInstruction[]) => {
  const ixs = buildProposeIxs({ multisigPda, vaultPda: vault, transactionIndex: nextIdx, creator: payer, innerIxs: inner, recentBlockhash: blockhash, memo: `Cairn: ${label}` });
  return simulate(`P. propose + approve "${label}" as member 1`, ixs, 200_000);
};
await proposeSim("stop protection", stop);
await proposeSim("withdraw SOL", [withdraw]);

await simulate("A. withdraw now, short still open (expected to FAIL)", [withdraw]);
await simulate("B. stop: revoke keeper + buy back the short", stop);
await simulate("C. stop then withdraw all protected SOL, in order", [...stop, withdraw]);
await simulate("D. stop at the default 200k compute limit", stop, 200_000);
await simulate("E. withdraw-after-stop at the default 200k limit", [...stop, withdraw], 400_000);
process.exit(0);
