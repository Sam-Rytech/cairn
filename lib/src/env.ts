import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import path from "node:path";

/** Repo root (lib/src/../..). All relative paths in .env resolve from here. */
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
config({ path: path.join(ROOT, ".env"), quiet: true });

export const env = (name: string, fallback?: string): string => {
  const v = process.env[name]?.trim();
  if (v) return v;
  if (fallback !== undefined) return fallback;
  throw new Error(`Missing ${name} in .env (see .env.example)`);
};

export const list = (name: string): string[] =>
  (process.env[name] ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export const RPC_URL = () => env("RPC_URL", "https://api.mainnet-beta.solana.com");
export const PHOENIX_API_URL = () => env("PHOENIX_API_URL", "https://perp-api.phoenix.trade");
export const fromRoot = (p: string) => (path.isAbsolute(p) ? p : path.join(ROOT, p));
