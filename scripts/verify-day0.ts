// Verify every Day 0 step without spending SOL: mainnet simulations with sigVerify off.
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import * as multisig from "@sqds/multisig";
import {
  RPC_URL, PHOENIX_API_URL, buildRegisterTx, env, getMultisigPda, getSquadsTreasury, getTraderState,
  getVaultPda, list, loadKeypair, phoenix, toWeb3Ix,
} from "@cairn/lib";

const c = new Connection(RPC_URL(), "confirmed");
let failures = 0;
const check = (ok: boolean, label: string, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? `  — ${detail}` : ""}`);
  if (!ok) failures++;
};
const simulate = async (wire: string, watch: PublicKey[] = []) => {
  const res = (await fetch(RPC_URL(), {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "simulateTransaction", params: [wire, {
      encoding: "base64", sigVerify: false, replaceRecentBlockhash: true,
      accounts: { encoding: "base64", addresses: watch.map((p) => p.toBase58()) },
    }] }),
  }).then((r) => r.json())) as any;
  if (!res.result) throw new Error(JSON.stringify(res.error));
  return res.result.value as { err: unknown; logs: string[] | null; accounts: ({ lamports: number } | null)[] };
};
const unsignedWire = async (payer: PublicKey, ixs: TransactionInstruction[]) => {
  const { blockhash } = await c.getLatestBlockhash();
  return new Transaction({ feePayer: payer, recentBlockhash: blockhash }).add(...ixs)
    .serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
};

console.log("== 0.2 / 0.3  environment ==");
check(!!RPC_URL() && !!PHOENIX_API_URL(), ".env loads", RPC_URL().replace(/api-key=[^&]+/, "api-key=***"));
const members = list("MEMBER_KEYPAIRS").map(loadKeypair);
const keeper = loadKeypair(env("KEEPER_KEYPAIR"));
check(members.length >= 2, "member keypairs load", members.map((m) => m.publicKey.toBase58().slice(0, 6)).join(", "));
check(!!keeper, "keeper keypair loads", keeper.publicKey.toBase58());
check((await c.getSlot()) > 0, "mainnet RPC reachable");
const status = await fetch(`${PHOENIX_API_URL()}/v1/view/exchange/status`);
check(status.ok, "Phoenix API reachable", `HTTP ${status.status}`);

console.log("\n== 0.4  Squads multisig creation (simulated) ==");
const rich = await getSquadsTreasury(c); // funded system account, stands in as creator/fee payer
const createKey = Keypair.generate();
const msPda = getMultisigPda(createKey.publicKey);
const vault = getVaultPda(msPda, 0);
const phantomStandIn = Keypair.generate().publicKey;
const createIx = multisig.instructions.multisigCreateV2({
  treasury: rich, creator: rich, multisigPda: msPda, configAuthority: null, threshold: 2,
  members: [...members.map((m) => m.publicKey), phantomStandIn].map((key) => ({ key, permissions: multisig.types.Permissions.all() })),
  timeLock: 0, createKey: createKey.publicKey, rentCollector: null,
});
const before = await c.getBalance(rich);
const msSim = await simulate(await unsignedWire(rich, [createIx]), [rich, msPda]);
check(msSim.err === null, "multisigCreateV2 2-of-3 simulates OK", JSON.stringify(msSim.err));
if (msSim.err) console.log((msSim.logs ?? []).slice(-5).join("\n"));
else console.log(`      cost to creator ${(before - (msSim.accounts[0]?.lamports ?? 0)) / LAMPORTS_PER_SOL} SOL (rent+fee; treasury fee nets out here)`);
check(!PublicKey.isOnCurve(vault.toBytes()), "vault PDA is off-curve", vault.toBase58());

console.log("\n== 0.5  Phoenix registration of the vault ==");
const feePayer = members[0]!;
const reg = await buildRegisterTx({ connection: c, authority: vault, feePayer });
check(!!reg.wire, "build-register-ixs returns instructions for new vault", `traderPda ${reg.traderPda}`);
const tx = Transaction.from(Buffer.from(reg.wire, "base64"));
const sigOf = (pk: string) => tx.signatures.find((s) => s.publicKey.toBase58() === pk);
const payerSig = sigOf(feePayer.publicKey.toBase58());
check(!!payerSig?.signature && tx.verifySignatures(false),
  "wire tx carries a valid fee-payer signature");
check(!!sigOf(reg.traderOnboarder) && !sigOf(reg.traderOnboarder)!.signature, "onboarder signature slot left empty for Phoenix");
check(!sigOf(vault.toBase58()), "vault is not a required signer");
const unfunded = await simulate(reg.wire);
check(JSON.stringify(unfunded.err).includes("AccountNotFound") || JSON.stringify(unfunded.err).includes("InsufficientFunds"),
  "exact wire tx only fails for lack of SOL in member 1", JSON.stringify(unfunded.err));
// Same instructions with a funded payer prove the Phoenix program accepts them.
const built = await phoenix().api.exchange().buildRegisterIxs({ traderAuthority: vault.toBase58(), txFeePayer: rich.toBase58() });
const b2 = await c.getBalance(rich);
const regSim = await simulate(await unsignedWire(rich, built.instructions.map(toWeb3Ix)), [rich]);
check(regSim.err === null, "registration simulates OK with a funded payer", JSON.stringify(regSim.err));
if (!regSim.err) console.log(`      cost to fee payer ${(b2 - (regSim.accounts[0]?.lamports ?? 0)) / LAMPORTS_PER_SOL} SOL`);

console.log("\n== vault:status path ==");
const st = await getTraderState(vault);
check(st.snapshot.subaccounts.length === 0, "trader-state API returns empty snapshot for unregistered vault", `slot ${st.slot}`);

console.log(`\n${failures ? `${failures} check(s) FAILED` : "All Day 0 checks passed (except the real sends, which need SOL)."}`);
process.exit(failures ? 1 : 0);
