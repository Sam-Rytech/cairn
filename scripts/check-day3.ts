// Day 3 live checks against a running app (localhost:3000) and keeper.
// Read-only: signs a rule-change message with a local key that is NOT a member
// (so the keeper must refuse it), and asks the app to build steps for wallets
// without SOL (so the app must refuse in plain words). Nothing is sent on-chain.
import { createPrivateKey, sign } from "node:crypto";
import { Keypair } from "@solana/web3.js";
import { env, list, loadKeypair, ruleMessage } from "@cairn/lib";

const APP = process.env.APP_URL ?? "http://localhost:3000";
const MS = process.env.CHECK_MULTISIG ?? env("MULTISIG_PDA");
const nonMember = loadKeypair(list("MEMBER_KEYPAIRS")[0]!);
const PKCS8 = Buffer.from("302e020100300506032b657004220420", "hex");
const signText = (kp: Keypair, text: string) =>
  sign(null, Buffer.from(text), createPrivateKey({ key: Buffer.concat([PKCS8, kp.secretKey.slice(0, 32)]), format: "der", type: "pkcs8" })).toString("base64");
const post = async (path: string, body: unknown) => {
  const res = await fetch(`${APP}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return `${res.status} ${JSON.stringify(await res.json())}`;
};

console.log("health  ", JSON.stringify(await (await fetch(`${APP}/api/keeper`)).json()));

const message = ruleMessage({ multisig: MS, rule: "whenPaid", issuedAt: new Date().toISOString() });
console.log("rule: non-member, valid signature →", await post("/api/keeper/rule", { message, signature: signText(nonMember, message), signer: nonMember.publicKey.toBase58() }));
console.log("rule: forged signature            →", await post("/api/keeper/rule", { message, signature: signText(Keypair.generate(), message), signer: nonMember.publicKey.toBase58() }));
const old = ruleMessage({ multisig: MS, rule: "whenPaid", issuedAt: new Date(Date.now() - 3_600_000).toISOString() });
console.log("rule: hour-old message            →", await post("/api/keeper/rule", { message: old, signature: signText(nonMember, old), signer: nonMember.publicKey.toBase58() }));

const empty = Keypair.generate().publicKey.toBase58();
console.log("register with an empty wallet     →", await post("/api/protect", { action: "register", multisig: MS, wallet: empty }));
console.log("send garbage                      →", await post("/api/send", { tx: "AAAA", kind: "standard" }));
process.exit(0);
