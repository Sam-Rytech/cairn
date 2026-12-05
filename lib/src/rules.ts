// Keeper rule changes ("Always protect" / "Protect when paid").
// A multisig member signs a short plain-text message in their wallet; the
// keeper checks the ed25519 signature and that the signer is a current member
// of the multisig on-chain. No shared secret, nothing for the app to leak.
// One member can change the rule: it only decides whether the short stays open
// while shorts pay funding, never moves funds. Every change is logged.
import { createPublicKey, verify } from "node:crypto";
import { Connection, PublicKey } from "@solana/web3.js";
import { RULE_MAX_AGE_MS, parseRuleMessage, type RuleChange } from "./ruleMessage";
import { fetchMultisig } from "./squads";

// DER prefix for a raw 32-byte ed25519 public key (SubjectPublicKeyInfo).
const ED25519_SPKI = Buffer.from("302a300506032b6570032100", "hex");
export const verifyEd25519 = (message: Uint8Array, signature: Uint8Array, signer: PublicKey) =>
  signature.length === 64 &&
  verify(null, message, createPublicKey({ key: Buffer.concat([ED25519_SPKI, signer.toBuffer()]), format: "der", type: "spki" }), signature);

export class RuleError extends Error {}

/**
 * Check a signed rule change. Throws RuleError with a plain-words reason.
 * `lastIssuedAt` blocks replaying an older signed message.
 */
export const verifyRuleChange = async (
  c: Connection,
  p: { message: string; signature: Uint8Array; signer: string },
  expectMultisig: PublicKey,
  lastIssuedAt: string | null,
  now = Date.now(),
): Promise<RuleChange & { signer: string }> => {
  const change = parseRuleMessage(p.message);
  if (!change) throw new RuleError("That isn't a Cairn rule-change message.");
  if (change.multisig !== expectMultisig.toBase58()) throw new RuleError("This keeper protects a different multisig.");
  const at = Date.parse(change.issuedAt);
  if (!Number.isFinite(at) || Math.abs(now - at) > RULE_MAX_AGE_MS) throw new RuleError("The signed message is too old. Try again.");
  if (lastIssuedAt && at <= Date.parse(lastIssuedAt)) throw new RuleError("A newer rule change was already applied.");
  let signer: PublicKey;
  try { signer = new PublicKey(p.signer); } catch { throw new RuleError("Bad signer address."); }
  if (!verifyEd25519(new TextEncoder().encode(p.message), p.signature, signer)) throw new RuleError("The signature doesn't match.");
  const ms = await fetchMultisig(c, expectMultisig);
  if (!ms.members.some((m) => m.key.equals(signer))) throw new RuleError("Only a member of this multisig can change the rule.");
  return { ...change, signer: signer.toBase58() };
};
