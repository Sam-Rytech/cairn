import { LOT_SIZE_SOL } from "./hedge";
import { PublicKey } from "@solana/web3.js";
import { getTraderState } from "./phoenix";

export interface HedgeState {
  registered: boolean;
  protectedSol: number; // native SOL collateral credited in Phoenix
  shortSol: number; // > 0 short; < 0 long
  entryPriceUsd: number | null;
  quoteCollateralUsd: number;
  riskState: string | null;
  /** Phoenix holds newly deposited collateral for a cooldown before it can be withdrawn. */
  cooldown: { lastDepositSlot: number; cooldownPeriodInSlots: number } | null;
  raw: unknown;
}

/** Phoenix quote lots are millionths of a USD (verified 7 Dec: collateral -2138 after one ~$6 order's fee). */
export const QUOTE_LOT_USD = 1e-6;

type RawPosition = { symbol: string; basePositionLots?: string; basePositionUnits?: string; entryPriceUsd?: string };

/**
 * Signed base position in SOL, negative for shorts. Phoenix's snapshot gives
 * `basePositionLots` (verified on mainnet 7 Dec: a 0.1 SOL short reads -10).
 * If a position exists but its size can't be read, throw: the keeper must
 * never trade on a position it can't see.
 */
export const positionBaseSol = (pos: RawPosition | undefined): number => {
  if (!pos) return 0;
  if (pos.basePositionLots != null && Number.isFinite(Number(pos.basePositionLots))) return Number(pos.basePositionLots) * LOT_SIZE_SOL;
  if (pos.basePositionUnits != null && Number.isFinite(Number(pos.basePositionUnits))) return Number(pos.basePositionUnits);
  throw new Error(`Can't read the ${pos.symbol} position size from Phoenix; not trading.`);
};

/** Read the vault's Phoenix subaccount 0. */
export const readHedgeState = async (vault: PublicKey, symbol = "SOL"): Promise<HedgeState> => {
  const st = await getTraderState(vault);
  const sub = st.snapshot.subaccounts.find((s) => s.subaccountIndex === 0);
  if (!sub) return { registered: false, protectedSol: 0, shortSol: 0, entryPriceUsd: null, quoteCollateralUsd: 0, riskState: null, cooldown: null, raw: st };
  const sol = sub.spotCollaterals?.find((c) => c.symbol.toUpperCase().startsWith("SOL"));
  const pos = (sub as unknown as { positions?: RawPosition[] }).positions?.find((p) => p.symbol.toUpperCase().startsWith(symbol));
  const base = positionBaseSol(pos);
  const margin = sub.margin as { riskState?: string } | undefined;
  return {
    registered: true,
    protectedSol: sol ? Number(sol.balance) / 10 ** sol.decimals : 0,
    shortSol: -base,
    entryPriceUsd: pos?.entryPriceUsd ? Number(pos.entryPriceUsd) : null,
    quoteCollateralUsd: Number(sub.collateral) * QUOTE_LOT_USD,
    riskState: margin?.riskState ?? null,
    cooldown: sub.cooldownStatus ?? null,
    raw: sub,
  };
};
