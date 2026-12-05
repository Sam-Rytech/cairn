// Pure hedge and runway math. No I/O. See architecture.md §6.
// Conventions: Q = SOL deposited and hedged, S0 = entry price, S = price now,
// H = short size in SOL (H = Q × hedgeRatio). Funding is cumulative USD
// received by the short (negative when the short paid).

export const SOL_COLLATERAL_WEIGHT = 0.8;
/** Placeholder until read from Phoenix market params (25x max → 4% initial). */
export const DEFAULT_MAINTENANCE_RATE = 0.02;
export const LOT_SIZE_SOL = 0.01;

export interface Position {
  collateralSol: number; // Q
  shortSol: number; // H (>= 0)
  entryPrice: number; // S0
  fundingUsd?: number;
}

/** Unrealized PnL of the short in USD. */
export const shortPnlUsd = (p: Position, price: number) => (p.entryPrice - price) * p.shortSol;

/** Phoenix-style effective collateral: weighted SOL + short PnL + funding. */
export const effectiveCollateralUsd = (p: Position, price: number, weight = SOL_COLLATERAL_WEIGHT) =>
  weight * p.collateralSol * price + shortPnlUsd(p, price) + (p.fundingUsd ?? 0);

export const maintenanceMarginUsd = (p: Position, price: number, mmRate = DEFAULT_MAINTENANCE_RATE) =>
  mmRate * p.shortSol * price;

/** True dollar value of the hedged bundle (unweighted SOL + short PnL + funding). */
export const hedgedValueUsd = (p: Position, price: number) =>
  p.collateralSol * price + shortPnlUsd(p, price) + (p.fundingUsd ?? 0);

/**
 * Price at which effective collateral meets maintenance margin, ignoring
 * funding. Returns Infinity when the position cannot be liquidated by a rise.
 * Solves w·Q·S − (S − S0)·H = m·H·S  ⇒  S = S0·H / (H(1+m) − w·Q).
 */
export const liquidationPrice = (p: Position, weight = SOL_COLLATERAL_WEIGHT, mmRate = DEFAULT_MAINTENANCE_RATE) => {
  if (p.shortSol <= 0) return Infinity;
  const denom = p.shortSol * (1 + mmRate) - weight * p.collateralSol;
  return denom <= 0 ? Infinity : (p.entryPrice * p.shortSol) / denom;
};

/** Runway in months; Infinity when burn is zero. */
export const runwayMonths = (assetsUsd: number, monthlyBurnUsd: number) =>
  monthlyBurnUsd <= 0 ? Infinity : Math.max(0, assetsUsd) / monthlyBurnUsd;

export interface Treasury {
  vaultSol: number; // SOL left in the vault (unhedged)
  vaultUsdc: number;
  position: Position; // SOL inside Phoenix
  monthlyBurnUsd: number;
}

export const runway = (t: Treasury, price: number) => {
  const outside = t.vaultSol * price + t.vaultUsdc;
  const hedged = hedgedValueUsd(t.position, price) + outside;
  const unhedged = (t.vaultSol + t.position.collateralSol) * price + t.vaultUsdc;
  return {
    hedgedUsd: hedged,
    unhedgedUsd: unhedged,
    hedgedMonths: runwayMonths(hedged, t.monthlyBurnUsd),
    unhedgedMonths: runwayMonths(unhedged, t.monthlyBurnUsd),
  };
};

/** "What if hedged" series for the chart: same SOL, entry at the first price. */
export const whatIfSeries = (prices: { t: number; price: number }[], sol: number, hedgeRatio = 1) => {
  if (!prices.length) return [];
  const entry = prices[0]!.price;
  const p: Position = { collateralSol: sol, shortSol: sol * hedgeRatio, entryPrice: entry };
  return prices.map(({ t, price }) => ({ t, unhedgedUsd: sol * price, hedgedUsd: hedgedValueUsd(p, price) }));
};

/** Hourly funding rate (fraction) → APR (fraction). */
export const hourlyRateToApr = (hourly: number) => hourly * 24 * 365;

/** Round SOL down to Phoenix lot size, avoiding float dust. */
const lotDecimals = (lot: number) => Math.max(0, -Math.floor(Math.log10(lot)));
export const toLots = (sol: number, lot = LOT_SIZE_SOL) =>
  Number((Math.floor(Math.round((sol / lot) * 1e6) / 1e6) * lot).toFixed(lotDecimals(lot)));
export const formatSol = (sol: number, lot = LOT_SIZE_SOL) => toLots(sol, lot).toFixed(lotDecimals(lot));

/**
 * USDC debt ratio: USDC owed (negative quote collateral) over the dollar value
 * of SOL collateral. ASSUMPTION: mirrors Phoenix's auto-conversion trigger
 * (default 50%); confirm the exact formula in liquidations.md.
 */
export const usdcDebtRatio = (quoteCollateralUsd: number, solCollateral: number, price: number) => {
  const debt = Math.max(0, -quoteCollateralUsd);
  if (debt === 0) return 0;
  const solUsd = solCollateral * price;
  return solUsd > 0 ? debt / solUsd : Infinity;
};
