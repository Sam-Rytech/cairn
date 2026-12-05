// One keeper decision tick: observe → decide (pure, tested) → act.
// The keeper key can only place/cancel orders on the vault's Phoenix account.
import { Connection, Keypair, PublicKey, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import {
  DEFAULT_KEEPER_CONFIG, buildKeeperMarketOrderIx, decide, explainKeeperError, formatSol, getSolMarket, readHedgeState, readTraderAccount,
  usdcDebtRatio, type FundingRule, type KeeperConfig, type KeeperDecision,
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
  error?: string;
  errorDetail?: string; // raw message when `error` was reworded
}


export const keeperConfigFromEnv = (): KeeperConfig => ({
  ...DEFAULT_KEEPER_CONFIG,
  fundingRule: (process.env.KEEPER_FUNDING_RULE as FundingRule) === "whenPaid" ? "whenPaid" : "always",
  hedgeRatio: Number(process.env.KEEPER_HEDGE_RATIO ?? DEFAULT_KEEPER_CONFIG.hedgeRatio),
});

export const runTick = async (p: { connection: Connection; vault: PublicKey; keeper: Keypair; live: boolean; cfg?: KeeperConfig }): Promise<TickEvent> => {
  const ev: TickEvent = { at: new Date().toISOString(), ok: false, live: p.live };
  try {
    const [state, market, trader] = await Promise.all([readHedgeState(p.vault), getSolMarket(), readTraderAccount(p.connection, p.vault)]);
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
    if (a.kind === "order") {
      const ix = await buildKeeperMarketOrderIx({ vault: p.vault, keeper: p.keeper.publicKey, side: a.side, baseUnits: formatSol(a.sizeSol) });
      const tx = new Transaction().add(ix);
      tx.feePayer = p.keeper.publicKey;
      if (p.live) {
        ev.tx = await sendAndConfirmTransaction(p.connection, tx, [p.keeper], { commitment: "confirmed" });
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
