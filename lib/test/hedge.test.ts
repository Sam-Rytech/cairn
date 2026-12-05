import { describe, expect, it } from "vitest";
import {
  effectiveCollateralUsd, formatSol, hedgedValueUsd, hourlyRateToApr, liquidationPrice,
  runway, runwayMonths, toLots, whatIfSeries, type Position,
} from "../src/hedge.js";

const p: Position = { collateralSol: 10, shortSol: 10, entryPrice: 100 };

describe("hedged value", () => {
  it("stays at Q × S0 whatever the price (no funding)", () => {
    for (const s of [20, 50, 100, 150, 300]) expect(hedgedValueUsd(p, s)).toBeCloseTo(1000, 9);
  });
  it("adds funding", () => expect(hedgedValueUsd({ ...p, fundingUsd: 12.5 }, 70)).toBeCloseTo(1012.5));
});

describe("effective collateral", () => {
  it("is 0.8·Q·S0 at entry", () => expect(effectiveCollateralUsd(p, 100)).toBeCloseTo(800));
  it("hits zero at 5 × S0 for a 1:1 hedge (architecture §6)", () => expect(effectiveCollateralUsd(p, 500)).toBeCloseTo(0));
  it("grows as price falls", () => expect(effectiveCollateralUsd(p, 50)).toBeCloseTo(0.8 * 10 * 50 + 500));
});

describe("liquidation price", () => {
  it("1:1 hedge, 2% maintenance → S0 / 0.22", () => expect(liquidationPrice(p)).toBeCloseTo(100 / 0.22, 6));
  it("is 5 × S0 with zero maintenance", () => expect(liquidationPrice(p, 0.8, 0)).toBeCloseTo(500));
  it("at the liquidation price, effective collateral equals maintenance", () => {
    const s = liquidationPrice(p);
    expect(effectiveCollateralUsd(p, s)).toBeCloseTo(0.02 * 10 * s, 6);
  });
  it("is Infinity with no short", () => expect(liquidationPrice({ ...p, shortSol: 0 })).toBe(Infinity));
  it("is Infinity when weighted collateral exceeds the short", () =>
    expect(liquidationPrice({ ...p, shortSol: 5 })).toBe(Infinity));
  it("higher leverage (less collateral) liquidates sooner", () =>
    expect(liquidationPrice({ ...p, collateralSol: 5 })).toBeLessThan(liquidationPrice(p)));
});

describe("runway", () => {
  it("demo numbers: 1,000 SOL at $62, $4,000/month → 15.5 months", () =>
    expect(runwayMonths(1000 * 62, 4000)).toBeCloseTo(15.5));
  it("zero burn → Infinity; negative assets → 0", () => {
    expect(runwayMonths(1, 0)).toBe(Infinity);
    expect(runwayMonths(-5, 100)).toBe(0);
  });
  it("after a 30% drop, hedged runway holds and unhedged falls", () => {
    const t = { vaultSol: 0, vaultUsdc: 0, monthlyBurnUsd: 4000, position: { collateralSol: 1000, shortSol: 1000, entryPrice: 62 } };
    const r = runway(t, 62 * 0.7);
    expect(r.hedgedMonths).toBeCloseTo(15.5);
    expect(r.unhedgedMonths).toBeCloseTo(15.5 * 0.7);
  });
  it("SOL left in the vault stays unhedged in both", () => {
    const t = { vaultSol: 10, vaultUsdc: 100, monthlyBurnUsd: 100, position: { collateralSol: 10, shortSol: 10, entryPrice: 100 } };
    const r = runway(t, 50);
    expect(r.hedgedUsd).toBeCloseTo(1000 + 500 + 100);
    expect(r.unhedgedUsd).toBeCloseTo(20 * 50 + 100);
  });
});

describe("what-if series", () => {
  it("hedged line is flat at the first price", () => {
    const s = whatIfSeries([{ t: 0, price: 100 }, { t: 1, price: 80 }, { t: 2, price: 120 }], 5);
    expect(s.map((x) => x.hedgedUsd)).toEqual([500, 500, 500]);
    expect(s.map((x) => x.unhedgedUsd)).toEqual([500, 400, 600]);
  });
  it("empty input → empty output", () => expect(whatIfSeries([], 5)).toEqual([]));
});

describe("units", () => {
  it("rounds down to 0.01 SOL lots without float dust", () => {
    expect(toLots(0.299999)).toBe(0.29);
    expect(toLots(0.3)).toBe(0.3);
    expect(toLots(0.1 + 0.2)).toBe(0.3);
    expect(formatSol(1.239)).toBe("1.23");
  });
  it("hourly funding → APR", () => expect(hourlyRateToApr(0.0001 / 8)).toBeCloseTo(0.1095));
});
