import { phoenix } from "./phoenix";

export interface FundingPoint { timestamp: number; fundingAmountPerUnit: string; markPrice: string }

/**
 * Average hourly funding rate paid to shorts, as a fraction of price.
 * Each point's `fundingAmountPerUnit` is USD per 1 SOL for that hour; positive
 * means longs paid shorts (matches the +5–12% APR to shorts measured 4 Dec).
 */
export const averageHourlyFunding = (points: FundingPoint[]): number => {
  const rates = points
    .map((p) => Number(p.fundingAmountPerUnit) / Number(p.markPrice))
    .filter((r) => Number.isFinite(r));
  return rates.length ? rates.reduce((a, b) => a + b, 0) / rates.length : 0;
};

export interface SolMarket {
  markPrice: number;
  trailing24hHourlyFunding: number;
  aprToShorts: number;
  points: number;
}

export interface MarketCache {
  /** Reuse a price this fresh without asking Phoenix again (ms). 0 always asks. */
  priceTtlMs?: number;
  /** Reuse the funding history this fresh (ms). Funding settles hourly, so minutes old is fine. */
  fundingTtlMs?: number;
}

// Last good answers, kept per process. Phoenix's public API rate-limits by IP; a refused
// request falls back to these (price up to 15 min old, funding up to 6 h) instead of failing.
const PRICE_STALE_MS = 15 * 60_000;
const FUNDING_STALE_MS = 6 * 3_600_000;
const lastPrice = new Map<string, { at: number; value: number }>();
const lastFunding = new Map<string, { at: number; hourly: number; points: number }>();

const cached = async <T extends { at: number }>(
  store: Map<string, T>, key: string, now: number, ttl: number, stale: number, load: () => Promise<T>,
): Promise<T> => {
  const prev = store.get(key);
  if (prev && now - prev.at < ttl) return prev;
  try {
    const fresh = await load();
    store.set(key, fresh);
    return fresh;
  } catch (e) {
    if (prev && now - prev.at < stale) return prev;
    throw e;
  }
};

export const getSolMarket = async (symbol = "SOL", now = Date.now(), cache: MarketCache = {}): Promise<SolMarket> => {
  const api = phoenix().api;
  const [price, funding] = await Promise.all([
    cached(lastPrice, symbol, now, cache.priceTtlMs ?? 0, PRICE_STALE_MS, async () =>
      ({ at: now, value: (await api.markets().getLatestMarketStats(symbol)).mark_price })),
    cached(lastFunding, symbol, now, cache.fundingTtlMs ?? 15 * 60_000, FUNDING_STALE_MS, async () => {
      const series = await api.funding().getFundingOverviewBySymbol(symbol, { startTime: now - 24 * 3600 * 1000, endTime: now });
      return { at: now, hourly: averageHourlyFunding(series.points), points: series.points.length };
    }),
  ]);
  return { markPrice: price.value, trailing24hHourlyFunding: funding.hourly, aprToShorts: funding.hourly * 24 * 365, points: funding.points };
};
