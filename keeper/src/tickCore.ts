// One keeper decision tick: observe → decide (pure, tested) → act.
// The keeper key can only place/cancel orders on the vault's Phoenix account.
import { Connection, Keypair, PublicKey, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import {
  DEFAULT_KEEPER_CONFIG, buildKeeperMarketOrderIx, decide, explainKeeperError, formatSol, getSolMarket, readHedgeState, readTraderAccount,
  usdcDebtRatio, type FundingRule, type GuardVerdict, type HedgeState, type KeeperConfig, type KeeperDecision,
} from "@cairn/lib";

export interface TickEvent {
  at: string;
  ok: boolean;
  live: boolean;
  markPrice?: number;
  aprToShorts?: number;
  protectedSol?: number;
  shortSol?: number;
  debtRatio?: number;
  riskState?: string | null;
  delegatedToKeeper?: boolean;
  decision?: KeeperDecision;
  tx?: string;
  simulated?: "ok" | string;
  /** Why an order the rules wanted was not sent (order-confirmation guard). */
  blocked?: string;
  error?: string;
  errorDetail?: string; // raw message when `error` was reworded
  /** Set when Phoenix refused fresh data and this tick used the last good reading (seconds old). */
  dataAgeSec?: number;
}


export const keeperConfigFromEnv = (): KeeperConfig => ({
  ...DEFAULT_KEEPER_CONFIG,
  fundingRule: (process.env.KEEPER_FUNDING_RULE as FundingRule) === "whenPaid" ? "whenPaid" : "always",
  hedgeRatio: Number(process.env.KEEPER_HEDGE_RATIO ?? DEFAULT_KEEPER_CONFIG.hedgeRatio),
});

// Phoenix's public API rate-limits by IP, and the keeper's shared host hits that limit.
// Price at most every 2 min and funding every 15 min. When Phoenix refuses, the keeper pauses
// its Phoenix calls (2, 4, 8, then 10 min) and keeps watching with the last good reading, up
// to 15 min old. It never sends an order from an old reading: orders wait for fresh data.
const KEEPER_MARKET_CACHE = { priceTtlMs: 120_000, fundingTtlMs: 15 * 60_000 };
const PAUSED_MARKET_CACHE = { priceTtlMs: 15 * 60_000, fundingTtlMs: 6 * 3_600_000 };
const STATE_STALE_MS = 15 * 60_000;
let lastState: { at: number; value: HedgeState } | null = null;
let pauseUntil = 0;
let strikes = 0;
const isRateLimit = (e: unknown) => /429|rate.?limit/i.test(e instanceof Error ? e.message : String(e));
const noteRefusal = (e: unknown, now: number) => {
  if (!isRateLimit(e)) return;
  strikes += 1;
  pauseUntil = now + Math.min(2 ** strikes, 10) * 60_000;
};
const usable = (now: number) => (lastState && now - lastState.at < STATE_STALE_MS ? lastState : null);

const readStateOrLast = async (vault: PublicKey, now: number) => {
  const last = usable(now);
  if (now < pauseUntil && last) return { state: last.value, ageMs: now - last.at };
  try {
    const value = await readHedgeState(vault);
    lastState = { at: now, value };
    strikes = 0;
    return { state: value, ageMs: 0 };
  } catch (e) {
    noteRefusal(e, now);
    const fallback = usable(now);
    if (fallback) return { state: fallback.value, ageMs: now - fallback.at };
    throw e;
  }
};

const marketOrRefusal = async (now: number) => {
  try {
    return await getSolMarket("SOL", now, now < pauseUntil ? PAUSED_MARKET_CACHE : KEEPER_MARKET_CACHE);
  } catch (e) {
    noteRefusal(e, now);
    throw e;
  }
};

export const runTick = async (p: {
  connection: Connection; vault: PublicKey; keeper: Keypair; live: boolean; cfg?: KeeperConfig;
  /** Order-confirmation guard: may this tick send a live order, given the short Phoenix reports now? */
  guard?: (shortSolNow: number) => GuardVerdict;
  /** Called after a live order is confirmed on-chain. */
  onOrderSent?: (beforeShortSol: number, expectedShortSol: number, tx: string) => void;
}): Promise<TickEvent> => {
  const ev: TickEvent = { at: new Date().toISOString(), ok: false, live: p.live };
  try {
    const now = Date.now();
    const [{ state, ageMs }, market, trader] = await Promise.all([readStateOrLast(p.vault, now), marketOrRefusal(now), readTraderAccount(p.connection, p.vault)]);
    if (ageMs > 0) ev.dataAgeSec = Math.round(ageMs / 1000);
    Object.assign(ev, { markPrice: market.markPrice, aprToShorts: market.aprToShorts, protectedSol: state.protectedSol, shortSol: state.shortSol, riskState: state.riskState });
    if (!state.registered) throw new Error("vault is not a Phoenix trader yet");
    ev.debtRatio = usdcDebtRatio(state.quoteCollateralUsd, state.protectedSol, market.markPrice);
    ev.delegatedToKeeper = !!trader && trader.positionAuthority.equals(p.keeper.publicKey);
    ev.decision = decide({
      protectedSol: state.protectedSol,
      currentShortSol: state.shortSol,
      trailing24hFundingHourly: market.trailing24hHourlyFunding,
      usdcDebtRatio: ev.debtRatio,
      delegatedToKeeper: ev.delegatedToKeeper,
    }, p.cfg ?? keeperConfigFromEnv());

    const a = ev.decision.action;
    const verdict = p.live ? p.guard?.(state.shortSol) : undefined;
    if (verdict?.note) { ev.blocked = verdict.note; ev.decision.alerts.push(verdict.note); }
    if (a.kind === "order" && ageMs > 0) {
      // Never trade on an old reading: wait for Phoenix to answer with fresh state.
      ev.blocked = `Phoenix is rate-limiting the keeper. It won't trade on a reading ${Math.round(ageMs / 60_000)} min old and will retry.`;
      ev.decision.alerts.push(ev.blocked);
    } else if (a.kind === "order" && verdict && !verdict.allowOrder) {
      // The rules want an order but the guard says no: send nothing this tick.
    } else if (a.kind === "order") {
      const ix = await buildKeeperMarketOrderIx({ vault: p.vault, keeper: p.keeper.publicKey, side: a.side, baseUnits: formatSol(a.sizeSol) });
      const tx = new Transaction().add(ix);
      tx.feePayer = p.keeper.publicKey;
      if (p.live) {
        ev.tx = await sendAndConfirmTransaction(p.connection, tx, [p.keeper], { commitment: "confirmed" });
        p.onOrderSent?.(state.shortSol, state.shortSol + (a.side === "short" ? a.sizeSol : -a.sizeSol), ev.tx);
      } else {
        tx.recentBlockhash = (await p.connection.getLatestBlockhash()).blockhash;
        tx.sign(p.keeper);
        const sim = await p.connection.simulateTransaction(tx);
        ev.simulated = sim.value.err ? JSON.stringify(sim.value.err) : "ok";
      }
    }
    ev.ok = true;
  } catch (e) {
    const raw = e instanceof Error ? e.message : String(e);
    ev.error = explainKeeperError(raw);
    if (ev.error !== raw) ev.errorDetail = raw;
  }
  return ev;
};
