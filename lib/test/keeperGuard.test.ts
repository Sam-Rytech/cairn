import { describe, expect, it } from "vitest";
import { checkGuard, newGuard, recordOrder } from "../src/keeperGuard";

const MIN = 60_000;

describe("order-confirmation guard", () => {
  it("allows the first order", () => {
    expect(checkGuard(newGuard(), 0, 0).allowOrder).toBe(true);
  });

  it("blocks a new order until Phoenix shows the last one", () => {
    const g = newGuard();
    recordOrder(g, 0, 0.1, "tx1aaaaaaaa", 0);
    const v = checkGuard(g, 0, 1 * MIN); // position still reads 0
    expect(v.allowOrder).toBe(false);
    expect(v.note).toMatch(/Waiting for Phoenix/);
  });

  it("the 7 Dec incident: the short never shows up → halts instead of re-ordering", () => {
    const g = newGuard();
    recordOrder(g, 0, 0.1, "5MrLkN1Ahxxxx", 0);
    for (const t of [1, 2, 3, 4]) expect(checkGuard(g, 0, t * MIN).allowOrder).toBe(false);
    const v = checkGuard(g, 0, 6 * MIN);
    expect(v.allowOrder).toBe(false);
    expect(v.note).toMatch(/Trading halted.*didn't change the position/);
    // stays halted even if the read later looks fine
    expect(checkGuard(g, 0.1, 10 * MIN).allowOrder).toBe(false);
  });

  it("clears once the position moves, then allows the next order", () => {
    const g = newGuard();
    recordOrder(g, 0, 0.1, "tx1aaaaaaaa", 0);
    expect(checkGuard(g, 0.1, 2 * MIN).allowOrder).toBe(true);
    expect(g.pending).toBeNull();
  });

  it("counts a buy-back as movement too", () => {
    const g = newGuard();
    recordOrder(g, 0.4, 0.1, "tx1aaaaaaaa", 0);
    expect(checkGuard(g, 0.1, 2 * MIN).allowOrder).toBe(true);
  });

  it("halts after 4 orders in an hour even if each one filled", () => {
    const g = newGuard();
    let short = 0;
    for (let i = 0; i < 4; i++) {
      expect(checkGuard(g, short, i * 5 * MIN).allowOrder).toBe(true);
      recordOrder(g, short, short + 0.1, `tx${i}aaaaaaa`, i * 5 * MIN);
      short += 0.1;
    }
    const v = checkGuard(g, short, 21 * MIN);
    expect(v.allowOrder).toBe(false);
    expect(v.note).toMatch(/4 orders in the last hour/);
  });

  it("forgets orders older than an hour", () => {
    const g = newGuard();
    for (let i = 0; i < 3; i++) { recordOrder(g, i * 0.1, (i + 1) * 0.1, `tx${i}aaaaaaa`, i * MIN); expect(checkGuard(g, (i + 1) * 0.1, i * MIN + 1).allowOrder).toBe(true); }
    recordOrder(g, 0.3, 0.4, "tx3aaaaaaa", 3 * MIN); // 4th order inside the hour
    expect(checkGuard(g, 0.4, 61 * MIN).allowOrder).toBe(true); // the first has aged out: 3 in the last hour
  });
});
