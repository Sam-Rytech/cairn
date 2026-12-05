// Server-only helpers for API routes.
import "server-only";
import { Connection, PublicKey } from "@solana/web3.js";
import { RPC_URL } from "@cairn/lib";
import fs from "node:fs";
import path from "node:path";

export const connection = () => new Connection(process.env.RPC_URL || RPC_URL(), "confirmed");

export const parseKey = (v: unknown, what: string): PublicKey => {
  try { return new PublicKey(String(v)); } catch { throw new BadRequest(`${what} isn't a valid Solana address.`); }
};

export class BadRequest extends Error {}

/**
 * Keeper public key: KEEPER_PUBKEY, else (development only) derived from the
 * local keypair file. Production never touches the keys folder, so a deploy
 * can't trace or bundle the keeper's secret key.
 */
export const keeperPubkey = (): PublicKey | undefined => {
  if (process.env.KEEPER_PUBKEY) return new PublicKey(process.env.KEEPER_PUBKEY);
  if (process.env.NODE_ENV === "production") return undefined;
  try {
    const file = path.resolve(/*turbopackIgnore: true*/ process.cwd(), "..", process.env.KEEPER_KEYPAIR || "keys/keeper.json");
    const raw = JSON.parse(fs.readFileSync(file, "utf8")) as number[];
    return new PublicKey(Uint8Array.from(raw).slice(32, 64));
  } catch {
    return undefined;
  }
};
