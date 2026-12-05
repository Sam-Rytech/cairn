import { Keypair } from "@solana/web3.js";
import { getBase58Encoder } from "@solana/kit";
import fs from "node:fs";
import path from "node:path";
import { fromRoot } from "./env";


/** Load a Solana CLI-format keypair file (JSON array of 64 bytes). */
export const loadKeypair = (file: string): Keypair => {
  const raw = JSON.parse(fs.readFileSync(fromRoot(file), "utf8")) as number[];
  return Keypair.fromSecretKey(Uint8Array.from(raw));
};

/**
 * Parse a secret key given as text: a JSON array of 64 bytes (Solana CLI file
 * format) or a base58 string (wallet export format).
 */
export const parseSecretKey = (text: string): Keypair => {
  const t = text.trim();
  let bytes: Uint8Array;
  try {
    bytes = t.startsWith("[") ? Uint8Array.from(JSON.parse(t) as number[]) : Uint8Array.from(getBase58Encoder().encode(t));
  } catch {
    throw new Error("Secret key isn't a JSON byte array or a base58 string.");
  }
  if (bytes.length !== 64) throw new Error(`Secret key must be 64 bytes, got ${bytes.length}.`);
  return Keypair.fromSecretKey(bytes);
};

/**
 * The keeper key: KEEPER_SECRET_KEY (for hosts like Render, where it's a
 * secret environment variable) or else the KEEPER_KEYPAIR file. If
 * KEEPER_PUBKEY is set too, the key must match it, so a host can't run with
 * a different key from the one the app puts in proposals.
 */
export const loadKeeperKeypair = (): Keypair => {
  const secret = process.env.KEEPER_SECRET_KEY?.trim();
  const file = process.env.KEEPER_KEYPAIR?.trim();
  if (!secret && !file) throw new Error("Set KEEPER_SECRET_KEY or KEEPER_KEYPAIR (see .env.example)");
  const kp = secret ? parseSecretKey(secret) : loadKeypair(file!);
  const expected = process.env.KEEPER_PUBKEY?.trim();
  if (expected && kp.publicKey.toBase58() !== expected)
    throw new Error(`Keeper key is ${kp.publicKey.toBase58()} but KEEPER_PUBKEY is ${expected}.`);
  return kp;
};

/** Write a new keypair file; refuses to overwrite an existing one. */
export const createKeypairFile = (file: string): Keypair => {
  const p = fromRoot(file);
  if (fs.existsSync(p)) return loadKeypair(file);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const kp = Keypair.generate();
  fs.writeFileSync(p, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
  return kp;
};
