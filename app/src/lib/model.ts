// Client-side view model: turn the API snapshot into the numbers the page shows.
import { hedgedValueUsd, liquidationPrice, runway, type Position, type Treasury } from "@cairn/lib/hedge";

export interface PricePoint { t: number; price: number; fundingPerUnit: number }
export interface Snapshot {
  at: string;
  multisig: { address: string; threshold: number; members: string[] } | null;
  vault: { address: string; sol: number; usdc: number } | null;
  hedge: {
    registered: boolean; protectedSol: number; shortSol: number; entryPriceUsd: number | null;
    quoteCollateralUsd: number; riskState: string | null;
    cooldown?: { lastDepositSlot: number; cooldownPeriodInSlots: number } | null;
    tradingAuthority?: string | null;
  } | null;
  market: { markPrice: number; aprToShorts: number };
  history: PricePoint[];
  error?: string;
  /** Set when the server served its last good read because Solana or Phoenix is down. */
  stale?: { reason: string; source: "solana" | "phoenix" | null };
}

export const EXAMPLE_SOL = 1000;
export const DEFAULT_BURN = 4000;

export type Mode = "example" | "unprotected" | "protected";
export interface ViewModel {
  mode: Mode;
  example: boolean;
  treasury: Treasury;
  mark: number;
  entry: number;
  liq: number;
  totalSol: number;
  protectedShare: number; // 0..1 of SOL that is hedged
}

export const cumulativeFunding = (h: PricePoint[], sol: number) => h.reduce((a, p) => a + p.fundingPerUnit * sol, 0);

export const toViewModel = (s: Snapshot, burn: number): ViewModel => {
  const mark = s.market.markPrice;
  if (!s.vault || !s.hedge) {
    const entry = s.history[0]?.price ?? mark;
    const position: Position = {
      collateralSol: EXAMPLE_SOL, shortSol: EXAMPLE_SOL, entryPrice: entry, fundingUsd: cumulativeFunding(s.history, EXAMPLE_SOL),
    };
    return {
      mode: "example", example: true, mark, entry, liq: liquidationPrice(position), totalSol: EXAMPLE_SOL, protectedShare: 1,
      treasury: { vaultSol: 0, vaultUsdc: 0, position, monthlyBurnUsd: burn },
    };
  }
  const totalSol = s.vault.sol + s.hedge.protectedSol;
  if (s.hedge.shortSol <= 0) {
    // Nothing protected yet: show what protecting all SOL at today's price would do.
    const position: Position = { collateralSol: totalSol, shortSol: totalSol, entryPrice: mark };
    return {
      mode: "unprotected", example: false, mark, entry: mark, liq: liquidationPrice(position), totalSol, protectedShare: 0,
      treasury: { vaultSol: 0, vaultUsdc: s.vault.usdc + s.hedge.quoteCollateralUsd, position, monthlyBurnUsd: burn },
    };
  }
  const entry = s.hedge.entryPriceUsd ?? mark;
  const position: Position = { collateralSol: s.hedge.protectedSol, shortSol: s.hedge.shortSol, entryPrice: entry };
  return {
    mode: "protected", example: false, mark, entry, liq: liquidationPrice(position), totalSol,
    protectedShare: totalSol > 0 ? Math.min(1, position.shortSol / totalSol) : 0,
    treasury: { vaultSol: s.vault.sol, vaultUsdc: s.vault.usdc + s.hedge.quoteCollateralUsd, position, monthlyBurnUsd: burn },
  };
};

export const runwayAt = (vm: ViewModel, price: number, share?: number) => runway(share == null ? vm.treasury : withShare(vm, share), price);

/** Whether the "how much to protect" control applies (nothing real is protected yet). */
export const canChooseShare = (vm: ViewModel) => vm.mode !== "protected";

/**
 * The same treasury with only `share` (0..1) of its SOL protected; the rest
 * stays plain SOL in the vault. Only for example / unprotected views, where
 * the protected position is hypothetical anyway.
 */
export const withShare = (vm: ViewModel, share: number): Treasury => {
  if (!canChooseShare(vm)) return vm.treasury;
  const f = Math.min(1, Math.max(0, share));
  const sol = vm.totalSol * f;
  const p = vm.treasury.position;
  const scale = p.collateralSol > 0 ? sol / p.collateralSol : 0;
  return {
    ...vm.treasury,
    vaultSol: vm.totalSol - sol,
    position: { ...p, collateralSol: sol, shortSol: sol, fundingUsd: p.fundingUsd == null ? undefined : p.fundingUsd * scale },
  };
};

/** "What if protected" series over the history window, funding included. */
export const whatIf = (h: PricePoint[], sol: number) => {
  if (!h.length) return [];
  const entry = h[0]!.price;
  let funding = 0;
  return h.map((p) => {
    funding += p.fundingPerUnit * sol;
    const pos: Position = { collateralSol: sol, shortSol: sol, entryPrice: entry, fundingUsd: funding };
    return { t: p.t, price: p.price, protectedUsd: hedgedValueUsd(pos, p.price), unprotectedUsd: sol * p.price };
  });
};

const usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const usd2 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtUsd = (n: number) => (Math.abs(n) >= 1000 ? usd0.format(n) : usd2.format(n));
export const fmtSol = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: n < 10 ? 3 : 1 })} SOL`;
export const fmtMonths = (m: number) => (Number.isFinite(m) ? `${m.toFixed(1)} months` : "no end date");
export const fmtPct = (f: number) => `${(f * 100).toFixed(1)}%`;
export const monthYear = (d: Date) => d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
export const addMonths = (from: Date, months: number) => new Date(from.getTime() + months * 30.4375 * 86_400_000);
export const shortAddr = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
