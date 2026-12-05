import { describe, expect, it } from "vitest";
import { averageHourlyFunding } from "../src/market.js";
import { usdcDebtRatio } from "../src/hedge.js";

describe("averageHourlyFunding", () => {
  it("uses USD-per-SOL over mark price (live sample, 4 Dec)", () => {
    const pts = [
      { timestamp: 1, fundingAmountPerUnit: "0.0008", markPrice: "62.14" },
      { timestamp: 2, fundingAmountPerUnit: "0.0007", markPrice: "60.73" },
    ];
    const h = averageHourlyFunding(pts);
    expect(h).toBeCloseTo((0.0008 / 62.14 + 0.0007 / 60.73) / 2, 12);
    expect(h * 8760).toBeGreaterThan(0.09); // ~10% APR to shorts
    expect(h * 8760).toBeLessThan(0.12);
  });
  it("negative when shorts pay", () => expect(averageHourlyFunding([{ timestamp: 1, fundingAmountPerUnit: "-0.001", markPrice: "50" }])).toBeLessThan(0));
  it("ignores bad points; empty → 0", () => {
    expect(averageHourlyFunding([])).toBe(0);
    expect(averageHourlyFunding([{ timestamp: 1, fundingAmountPerUnit: "x", markPrice: "50" }])).toBe(0);
  });
});

describe("usdcDebtRatio", () => {
  it("0 with positive or zero USDC", () => { expect(usdcDebtRatio(10, 1, 50)).toBe(0); expect(usdcDebtRatio(0, 1, 50)).toBe(0); });
  it("debt over SOL value", () => expect(usdcDebtRatio(-20, 1, 50)).toBeCloseTo(0.4));
  it("Infinity with debt and no SOL", () => expect(usdcDebtRatio(-1, 0, 50)).toBe(Infinity));
});
