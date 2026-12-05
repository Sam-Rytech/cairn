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

/**
 * Read the vault's Phoenix subaccount 0. ASSUMPTION (verify on Day 1 with a
 * real position): `basePositionUnits` is signed, negative for shorts.
 */
export const readHedgeState = async (vault: PublicKey, symbol = "SOL"): Promise<HedgeState> => {
  const st = await getTraderState(vault);
  const sub = st.snapshot.subaccounts.find((s) => s.subaccountIndex === 0);
  if (!sub) return { registered: false, protectedSol: 0, shortSol: 0, entryPriceUsd: null, quoteCollateralUsd: 0, riskState: null, cooldown: null, raw: st };
  const sol = sub.spotCollaterals?.find((c) => c.symbol.toUpperCase().startsWith("SOL"));
  const pos = (sub as unknown as { positions?: { symbol: string; basePositionUnits?: string; entryPriceUsd?: string }[] }).positions
    ?.find((p) => p.symbol.toUpperCase().startsWith(symbol));
  const base = Number(pos?.basePositionUnits ?? 0);
  const margin = sub.margin as { riskState?: string } | undefined;
  return {
    registered: true,
    protectedSol: sol ? Number(sol.balance) / 10 ** sol.decimals : 0,
    shortSol: -base,
    entryPriceUsd: pos?.entryPriceUsd ? Number(pos.entryPriceUsd) : null,
    quoteCollateralUsd: Number(sub.collateral),
    riskState: margin?.riskState ?? null,
    cooldown: sub.cooldownStatus ?? null,
    raw: sub,
  };
};
