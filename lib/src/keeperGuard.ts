// Order-confirmation guard for the keeper (added after the 7 Dec incident,
// where a misread position made the keeper re-send the same short each tick).
//
// After every live order the keeper records what the short was before and
// what it should become. It places no new order until Phoenix shows the short
// has moved. If it hasn't moved within `confirmWithinMs`, or too many orders
// go out in an hour, trading halts until the keeper is restarted. Pure, so it
// can be tested without a chain.
import { LOT_SIZE_SOL } from "./hedge";

export interface PendingOrder { beforeShortSol: number; expectedShortSol: number; at: number; tx: string }

export interface GuardState {
  pending: PendingOrder | null;
  halted: string | null; // reason; set once, cleared only by a restart
  orderTimes: number[]; // live orders sent, ms
}

export interface GuardLimits { confirmWithinMs: number; maxOrdersPerHour: number }
export const DEFAULT_GUARD_LIMITS: GuardLimits = { confirmWithinMs: 5 * 60_000, maxOrdersPerHour: 4 };

export const newGuard = (): GuardState => ({ pending: null, halted: null, orderTimes: [] });

export interface GuardVerdict { allowOrder: boolean; note?: string }

/**
 * Call each tick with the short Phoenix reports now. Updates `g` and says
 * whether this tick may send an order.
 */
export const checkGuard = (g: GuardState, shortSolNow: number, now: number, limits = DEFAULT_GUARD_LIMITS): GuardVerdict => {
  if (g.halted) return { allowOrder: false, note: `Trading halted: ${g.halted}` };
  g.orderTimes = g.orderTimes.filter((t) => now - t < 3_600_000);
  if (g.pending) {
    const moved = Math.abs(shortSolNow - g.pending.beforeShortSol) >= LOT_SIZE_SOL / 2;
    if (moved) {
      g.pending = null;
    } else if (now - g.pending.at < limits.confirmWithinMs) {
      return { allowOrder: false, note: `Waiting for Phoenix to show the last order (short still ${shortSolNow} SOL)` };
    } else {
      g.halted = `the order ${g.pending.tx.slice(0, 8)}… didn't change the position within ${Math.round(limits.confirmWithinMs / 60_000)} min ` +
        `(short ${g.pending.beforeShortSol} SOL, expected ${g.pending.expectedShortSol}). Check Phoenix, then restart the keeper.`;
      return { allowOrder: false, note: `Trading halted: ${g.halted}` };
    }
  }
  if (g.orderTimes.length >= limits.maxOrdersPerHour) {
    g.halted = `${g.orderTimes.length} orders in the last hour (limit ${limits.maxOrdersPerHour}). Check Phoenix, then restart the keeper.`;
    return { allowOrder: false, note: `Trading halted: ${g.halted}` };
  }
  return { allowOrder: true };
};

/** Record a live order that was sent. */
export const recordOrder = (g: GuardState, beforeShortSol: number, expectedShortSol: number, tx: string, now: number) => {
  g.pending = { beforeShortSol, expectedShortSol, at: now, tx };
  g.orderTimes.push(now);
};
