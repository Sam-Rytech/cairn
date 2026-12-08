// One keeper decision tick: observe → decide (pure, tested) → act.
// The keeper key can only place/cancel orders on the vault's Phoenix account.
import { Connection, Keypair, PublicKey, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import {
  DEFAULT_KEEPER_CONFIG, buildKeeperMarketOrderIx, decide, explainKeeperError, formatSol, getSolMarket, readHedgeState, readTraderAccount,
  usdcDebtRatio, type FundingRule, type GuardVerdict, type KeeperConfig, type KeeperDecision,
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
}


export const keeperConfigFromEnv = (): KeeperConfig => ({
  ...DEFAULT_KEEPER_CONFIG,
  fundingRule: (process.env.KEEPER_FUNDING_RULE as FundingRule) === "whenPaid" ? "whenPaid" : "always",
  hedgeRatio: Number(process.env.KEEPER_HEDGE_RATIO ?? DEFAULT_KEEPER_CONFIG.hedgeRatio),
});

// Price at most every 2 min and funding every 15 min, instead of both every tick: Phoenix's
// public API rate-limits by IP, and Render's shared IPs hit that limit. Trader state stays fresh.
const KEEPER_MARKET_CACHE = { priceTtlMs: 120_000, fundingTtlMs: 15 * 60_000 };

export const runTick = async (p: {
  connection: Connection; vault: PublicKey; keeper: Keypair; live: boolean; cfg?: KeeperConfig;
  /** Order-confirmation guard: may this tick send a live order, given the short Phoenix reports now? */
  guard?: (shortSolNow: number) => GuardVerdict;
  /** Called after a live order is confirmed on-chain. */
  onOrderSent?: (beforeShortSol: number, expectedShortSol: number, tx: string) => void;
}): Promise<TickEvent> => {
  const ev: TickEvent = { at: new Date().toISOString(), ok: false, live: p.live };
  try {
    const [state, market, trader] = await Promise.all([readHedgeState(p.vault), getSolMarket("SOL", Date.now(), KEEPER_MARKET_CACHE), readTraderAccount(p.connection, p.vault)]);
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
    if (a.kind === "order" && verdict && !verdict.allowOrder) {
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
