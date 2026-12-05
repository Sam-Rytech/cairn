import { Keypair } from "@solana/web3.js";
import fs from "node:fs";
import path from "node:path";
import { fromRoot } from "./env";

/** Load a Solana CLI-format keypair file (JSON array of 64 bytes). */
export const loadKeypair = (file: string): Keypair => {
  const raw = JSON.parse(fs.readFileSync(fromRoot(file), "utf8")) as number[];
  return Keypair.fromSecretKey(Uint8Array.from(raw));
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
