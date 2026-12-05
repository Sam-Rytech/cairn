import { Keypair } from "@solana/web3.js";
import { getBase58Decoder } from "@solana/kit";
import { afterEach, describe, expect, it } from "vitest";
import { loadKeeperKeypair, parseSecretKey } from "../src/keys";

const kp = Keypair.generate();
const saved = { ...process.env };
afterEach(() => { process.env = { ...saved }; });

describe("keeper key from text", () => {
  it("reads the JSON byte-array format", () => {
    expect(parseSecretKey(JSON.stringify(Array.from(kp.secretKey))).publicKey.equals(kp.publicKey)).toBe(true);
  });
  it("reads the base58 format", () => {
    expect(parseSecretKey(getBase58Decoder().decode(kp.secretKey)).publicKey.equals(kp.publicKey)).toBe(true);
  });
  it("rejects junk and wrong lengths", () => {
    expect(() => parseSecretKey("not a key!")).toThrow(/JSON byte array or a base58/);
    expect(() => parseSecretKey("[1,2,3]")).toThrow(/64 bytes/);
  });
  it("refuses a key that doesn't match KEEPER_PUBKEY", () => {
    process.env.KEEPER_SECRET_KEY = JSON.stringify(Array.from(kp.secretKey));
    process.env.KEEPER_PUBKEY = Keypair.generate().publicKey.toBase58();
    expect(() => loadKeeperKeypair()).toThrow(/KEEPER_PUBKEY/);
    process.env.KEEPER_PUBKEY = kp.publicKey.toBase58();
    expect(loadKeeperKeypair().publicKey.equals(kp.publicKey)).toBe(true);
  });
});
