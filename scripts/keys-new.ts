// Create local keypairs for members and the keeper (skips files that exist).
import { createKeypairFile, env, list } from "@cairn/lib";

const files = [...list("MEMBER_KEYPAIRS"), env("KEEPER_KEYPAIR", "keys/keeper.json")];
if (!list("MEMBER_KEYPAIRS").length) files.unshift("keys/member1.json", "keys/member2.json");
for (const f of files) console.log(`${f.padEnd(24)} ${createKeypairFile(f).publicKey.toBase58()}`);
console.log("\nFund the FIRST member key with ~0.04 SOL for G0 (Phoenix registration ~0.028 + multisig rent ~0.003 + fees). Day 1 adds ~0.1 SOL collateral..");
