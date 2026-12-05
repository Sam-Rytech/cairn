import { createPrivateKey, sign } from "node:crypto";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { describe, expect, it, vi } from "vitest";

const member = Keypair.generate();
const outsider = Keypair.generate();
const multisig = Keypair.generate().publicKey;

vi.mock("../src/squads", () => ({
  fetchMultisig: async () => ({ members: [{ key: member.publicKey }] }),
}));

const { parseRuleMessage, ruleMessage } = await import("../src/ruleMessage");
const { RuleError, verifyEd25519, verifyRuleChange } = await import("../src/rules");

// Sign like a wallet's signMessage: raw ed25519 over the UTF-8 bytes.
const PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");
const signText = (kp: Keypair, text: string) =>
  new Uint8Array(sign(null, Buffer.from(text), createPrivateKey({ key: Buffer.concat([PKCS8_PREFIX, kp.secretKey.slice(0, 32)]), format: "der", type: "pkcs8" })));

const c = {} as Connection;
const now = Date.parse("2026-12-07T12:00:00Z");
const msg = (o: Partial<{ multisig: string; rule: "always" | "whenPaid"; issuedAt: string }> = {}) =>
  ruleMessage({ multisig: multisig.toBase58(), rule: "whenPaid", issuedAt: new Date(now - 60_000).toISOString(), ...o });

describe("rule messages", () => {
  it("round-trips through parse", () => {
    const text = msg();
    expect(text).toMatch(/Protect when paid/);
    expect(parseRuleMessage(text)).toEqual({ multisig: multisig.toBase58(), rule: "whenPaid", issuedAt: new Date(now - 60_000).toISOString() });
    expect(parseRuleMessage(text + " extra")).toBeNull();
  });
  it("verifies a real ed25519 wallet signature and rejects a tampered one", () => {
    const text = msg();
    const sig = signText(member, text);
    expect(verifyEd25519(Buffer.from(text), sig, member.publicKey)).toBe(true);
    expect(verifyEd25519(Buffer.from(text.replace("whenPaid", "always")), sig, member.publicKey)).toBe(false);
    expect(verifyEd25519(Buffer.from(text), sig, outsider.publicKey)).toBe(false);
  });
});

describe("verifyRuleChange", () => {
  const ok = (text: string, kp = member) => ({ message: text, signature: signText(kp, text), signer: kp.publicKey.toBase58() });
  it("accepts a fresh change signed by a member", async () => {
    const r = await verifyRuleChange(c, ok(msg()), multisig, null, now);
    expect(r).toMatchObject({ rule: "whenPaid", signer: member.publicKey.toBase58() });
  });
  it("refuses non-members, other multisigs, stale and replayed messages", async () => {
    await expect(verifyRuleChange(c, ok(msg(), outsider), multisig, null, now)).rejects.toThrow(/Only a member/);
    await expect(verifyRuleChange(c, ok(msg({ multisig: Keypair.generate().publicKey.toBase58() })), multisig, null, now)).rejects.toThrow(/different multisig/);
    await expect(verifyRuleChange(c, ok(msg({ issuedAt: new Date(now - 11 * 60_000).toISOString() })), multisig, null, now)).rejects.toThrow(/too old/);
    const text = msg();
    await expect(verifyRuleChange(c, ok(text), multisig, new Date(now).toISOString(), now)).rejects.toThrow(/newer rule change/);
  });
  it("refuses a signature that doesn't match the claimed signer", async () => {
    const text = msg();
    const forged = { message: text, signature: signText(outsider, text), signer: member.publicKey.toBase58() };
    await expect(verifyRuleChange(c, forged, multisig, null, now)).rejects.toBeInstanceOf(RuleError);
  });
  it("refuses unrelated text", async () => {
    await expect(verifyRuleChange(c, ok("hello"), new PublicKey(multisig), null, now)).rejects.toThrow(/isn't a Cairn/);
  });
});
