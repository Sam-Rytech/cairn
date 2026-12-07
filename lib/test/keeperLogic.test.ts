import { describe, expect, it } from "vitest";
import { DEFAULT_KEEPER_CONFIG as cfg, decide, type KeeperObservation } from "../src/keeperLogic.js";

const obs = (o: Partial<KeeperObservation>): KeeperObservation => ({
  protectedSol: 1, currentShortSol: 0, trailing24hFundingHourly: 0.00001, usdcDebtRatio: 0, ...o,
});

describe("keeper decide()", () => {
  it("opens the full short when unhedged", () => {
    const d = decide(obs({ protectedSol: 0.2 }));
    expect(d.targetShortSol).toBe(0.2);
    expect(d.action).toMatchObject({ kind: "order", side: "short", sizeSol: 0.2, reduceOnly: false });
  });
  it("holds inside the 2% band", () => expect(decide(obs({ protectedSol: 10, currentShortSol: 9.9 })).action.kind).toBe("hold"));
  it("grows the short after more collateral arrives (G1b)", () =>
    expect(decide(obs({ protectedSol: 0.25, currentShortSol: 0.2 })).action).toMatchObject({ side: "short", sizeSol: 0.05 }));
  it("shrinks reduce-only when collateral leaves", () =>
    expect(decide(obs({ protectedSol: 0.1, currentShortSol: 0.2 })).action).toMatchObject({ side: "cover", sizeSol: 0.1, reduceOnly: true }));
  it("never orders more than protected SOL", () => {
    const a = decide(obs({ protectedSol: 1 }), { ...cfg, hedgeRatio: 3 }).action;
    expect(a).toMatchObject({ kind: "order", sizeSol: 1 });
  });
  it("never covers more than the current short (no flip to long)", () => {
    const a = decide(obs({ protectedSol: 0, currentShortSol: 0.5 })).action;
    expect(a).toMatchObject({ side: "cover", sizeSol: 0.5, reduceOnly: true });
  });
  it("flattens an unexpected long with a reduce-only sell and alerts", () => {
    const d = decide(obs({ protectedSol: 1, currentShortSol: -0.3 }));
    expect(d.action).toMatchObject({ side: "short", sizeSol: 0.3, reduceOnly: true });
    expect(d.alerts.join()).toMatch(/LONG/);
  });
  it("holds when the change is below one lot", () =>
    expect(decide(obs({ protectedSol: 0.005 })).action.kind).toBe("hold"));
  it("'always' keeps hedging when shorts pay funding", () =>
    expect(decide(obs({ trailing24hFundingHourly: -0.0001 })).targetShortSol).toBe(1));
  it("'whenPaid' steps aside below −10% APR and closes the short", () => {
    const d = decide(obs({ currentShortSol: 1, trailing24hFundingHourly: -0.15 / 8760 }), { ...cfg, fundingRule: "whenPaid" });
    expect(d.targetShortSol).toBe(0);
    expect(d.action).toMatchObject({ side: "cover", sizeSol: 1, reduceOnly: true });
    expect(d.alerts.join()).toMatch(/Stepping aside/);
  });
  it("'whenPaid' warns before stepping aside", () => {
    const d = decide(obs({ currentShortSol: 1, trailing24hFundingHourly: -0.07 / 8760 }), { ...cfg, fundingRule: "whenPaid" });
    expect(d.targetShortSol).toBe(1);
    expect(d.alerts.join()).toMatch(/nearing/);
  });
  it("alerts when USDC debt ratio passes 35%", () =>
    expect(decide(obs({ currentShortSol: 1, usdcDebtRatio: 0.4 })).alerts.join()).toMatch(/top-up/));
  it("'whenPaid' doesn't flap: once aside, it stays aside until APR recovers above −5%", () => {
    const paid = { ...cfg, fundingRule: "whenPaid" as const };
    const hourly = (apr: number) => apr / 8760;
    // In position at −8%: between the two lines, keep the short.
    expect(decide(obs({ currentShortSol: 1, trailing24hFundingHourly: hourly(-0.08) }), paid).action.kind).toBe("hold");
    // Aside at −8%: still aside, no re-open.
    const aside = decide(obs({ currentShortSol: 0, trailing24hFundingHourly: hourly(-0.08) }), paid);
    expect(aside.action.kind).toBe("hold");
    expect(aside.targetShortSol).toBe(0);
    // Aside at −3%: re-open the full short.
    const back = decide(obs({ currentShortSol: 0, trailing24hFundingHourly: hourly(-0.03) }), paid);
    expect(back.action).toMatchObject({ kind: "order", side: "short", sizeSol: 1 });
  });
  it("'always' ignores funding entirely", () => {
    const d = decide(obs({ currentShortSol: 0, trailing24hFundingHourly: -0.5 / 8760 }), { ...cfg, fundingRule: "always" });
    expect(d.action).toMatchObject({ kind: "order", side: "short", sizeSol: 1 });
  });
  it("stands down once trading rights are taken back, even with a gap to the target", () => {
    for (const currentShortSol of [0, 0.5, 2]) {
      const d = decide(obs({ currentShortSol, delegatedToKeeper: false }));
      expect(d.action).toEqual({ kind: "hold", reason: "trading rights revoked; standing down" });
    }
  });
});

import { positionBaseSol } from "../src/state";
describe("Phoenix position size", () => {
  it("reads basePositionLots (0.01 SOL lots): -10 lots is a 0.1 SOL short", () => {
    expect(positionBaseSol({ symbol: "SOL", basePositionLots: "-10" })).toBeCloseTo(-0.1, 9);
  });
  it("is zero with no position", () => { expect(positionBaseSol(undefined)).toBe(0); });
  it("refuses to guess when the size is missing", () => {
    expect(() => positionBaseSol({ symbol: "SOL", entryPriceUsd: "61.07" })).toThrow(/not trading/);
  });
});
