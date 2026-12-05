// Server-side read model for the app: one call → everything the page shows.
import { Connection, PublicKey } from "@solana/web3.js";
import { RPC_URL } from "./env";
import { getSolMarket } from "./market";
import { phoenix } from "./phoenix";
import { SQUADS_PROGRAM_ID, fetchMultisig, getVaultPda } from "./squads";
import { readHedgeState, type HedgeState } from "./state";
import { readTraderAccount } from "./withdrawAttempt";
import { fromSource } from "./errors";

const USDC_MINT = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");

export interface PricePoint { t: number; price: number; fundingPerUnit: number }

export interface TreasurySnapshot {
  at: string;
  multisig: { address: string; threshold: number; members: string[] } | null;
  vault: { address: string; sol: number; usdc: number } | null;
  /** tradingAuthority: who may place orders on the vault's Phoenix account now (vault itself, or the delegated keeper). */
  hedge: (Omit<HedgeState, "raw"> & { tradingAuthority: string | null }) | null;
  market: { markPrice: number; aprToShorts: number };
  history: PricePoint[]; // hourly, oldest first, last 7 days
}

/** Hourly SOL mark + funding for the last `days` days, oldest first. */
export const getSolHistory = async (days = 7, now = Date.now()): Promise<PricePoint[]> => {
  const series = await phoenix().api.funding().getFundingOverviewBySymbol("SOL", { startTime: now - days * 86_400_000, endTime: now });
  return series.points
    .map((p) => ({ t: Number(p.timestamp) < 1e12 ? Number(p.timestamp) * 1000 : Number(p.timestamp), price: Number(p.markPrice), fundingPerUnit: Number(p.fundingAmountPerUnit) }))
    .filter((p) => Number.isFinite(p.price) && p.price > 0)
    .sort((a, b) => a.t - b.t);
};

export const getVaultUsdc = async (c: Connection, owner: PublicKey) => {
  const res = await c.getParsedTokenAccountsByOwner(owner, { mint: USDC_MINT });
  return res.value.reduce((s, a) => s + Number(a.account.data.parsed?.info?.tokenAmount?.uiAmount ?? 0), 0);
};

export class TreasuryError extends Error {
  constructor(readonly code: "not_found" | "not_multisig", message: string) { super(message); }
}

export const readTreasury = async (multisigAddress?: string): Promise<TreasurySnapshot> => {
  // Each read is tagged with where it came from, so an outage can be named.
  const [market, history] = await Promise.all([fromSource("phoenix", getSolMarket()), fromSource("phoenix", getSolHistory(7))]);
  const base = { at: new Date().toISOString(), market: { markPrice: market.markPrice, aprToShorts: market.aprToShorts }, history };
  if (!multisigAddress) return { ...base, multisig: null, vault: null, hedge: null };

  const c = new Connection(RPC_URL(), "confirmed");
  const multisigPda = new PublicKey(multisigAddress);
  const info = await fromSource("solana", c.getAccountInfo(multisigPda));
  if (!info) throw new TreasuryError("not_found", "Nothing exists at that address on Solana mainnet. Check you copied the whole multisig address.");
  if (!info.owner.equals(SQUADS_PROGRAM_ID))
    throw new TreasuryError("not_multisig", "That address isn't a Squads v4 multisig. In the Squads app, copy the multisig address (not the vault).");
  const vault = getVaultPda(multisigPda, 0);
  const [ms, lamports, usdc, hedge, trader] = await Promise.all([
    fromSource("solana", fetchMultisig(c, multisigPda)),
    fromSource("solana", c.getBalance(vault)),
    fromSource("solana", getVaultUsdc(c, vault)),
    fromSource("phoenix", readHedgeState(vault)),
    readTraderAccount(c, vault).catch(() => null),
  ]);
  const { raw: _raw, ...hedgeView } = hedge;
  return {
    ...base,
    multisig: { address: multisigAddress, threshold: ms.threshold, members: ms.members.map((m) => m.key.toBase58()) },
    vault: { address: vault.toBase58(), sol: lamports / 1e9, usdc },
    hedge: { ...hedgeView, tradingAuthority: trader?.positionAuthority.toBase58() ?? null },
  };
};
