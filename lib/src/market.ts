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

export const getSolMarket = async (symbol = "SOL", now = Date.now()): Promise<SolMarket> => {
  const api = phoenix().api;
  const [stats, series] = await Promise.all([
    api.markets().getLatestMarketStats(symbol),
    api.funding().getFundingOverviewBySymbol(symbol, { startTime: now - 24 * 3600 * 1000, endTime: now }),
  ]);
  const hourly = averageHourlyFunding(series.points);
  return { markPrice: stats.mark_price, trailing24hHourlyFunding: hourly, aprToShorts: hourly * 24 * 365, points: series.points.length };
};
