// Pure keeper decision: given observed state, what (if anything) to trade.
// Safety rules live here so they are unit-tested: never long, never larger than
// protected SOL, never a withdraw.
import { LOT_SIZE_SOL, hourlyRateToApr, toLots } from "./hedge";

export type FundingRule = "always" | "whenPaid";

export interface KeeperConfig {
  hedgeRatio: number; // default 1.0
  bandFraction: number; // rebalance when |current − target| > band × target (default 0.02)
  fundingRule: FundingRule;
  stepAsideAprBelow: number; // whenPaid: step aside when trailing APR to shorts < this (default −0.10)
  resumeAprAbove: number; // whenPaid: once aside, re-open only when APR > this (default −0.05), so it doesn't flap
  debtAlertRatio: number; // alert above this USDC debt ratio (default 0.35)
  lot: number;
}

export const DEFAULT_KEEPER_CONFIG: KeeperConfig = {
  hedgeRatio: 1,
  bandFraction: 0.02,
  fundingRule: "always",
  stepAsideAprBelow: -0.1,
  resumeAprAbove: -0.05,
  debtAlertRatio: 0.35,
  lot: LOT_SIZE_SOL,
};

export interface KeeperObservation {
  protectedSol: number; // SOL collateral in Phoenix
  currentShortSol: number; // >0 short, <0 would be long (should never happen)
  trailing24hFundingHourly: number; // average hourly rate paid to shorts (fraction; + = shorts paid)
  usdcDebtRatio: number; // 0..1
  /** false once members take trading rights back (unwind). Missing = assume delegated. */
  delegatedToKeeper?: boolean;
}

export type KeeperAction =
  | { kind: "hold"; reason: string }
  | { kind: "order"; side: "short" | "cover"; sizeSol: number; reduceOnly: boolean; reason: string };

export interface KeeperDecision {
  targetShortSol: number;
  action: KeeperAction;
  alerts: string[];
}

export const decide = (obs: KeeperObservation, cfg: KeeperConfig = DEFAULT_KEEPER_CONFIG): KeeperDecision => {
  const alerts: string[] = [];
  const apr = hourlyRateToApr(obs.trailing24hFundingHourly);
  // Already aside = SOL is protected but no short is open. Hysteresis: leave below
  // stepAsideAprBelow, come back only above resumeAprAbove.
  const aside = obs.protectedSol >= cfg.lot && obs.currentShortSol < cfg.lot / 2;
  const stepAside = cfg.fundingRule === "whenPaid" && apr < (aside ? cfg.resumeAprAbove : cfg.stepAsideAprBelow);
  if (cfg.fundingRule === "whenPaid" && apr < cfg.resumeAprAbove && !stepAside)
    alerts.push(`Funding to shorts is ${(apr * 100).toFixed(1)}% APR, nearing the step-aside level`);
  if (stepAside) alerts.push(`Stepping aside: shorts paying ${(-apr * 100).toFixed(1)}% APR`);
  if (obs.usdcDebtRatio > cfg.debtAlertRatio)
    alerts.push(`USDC debt ratio ${(obs.usdcDebtRatio * 100).toFixed(0)}% > ${(cfg.debtAlertRatio * 100).toFixed(0)}%: propose a USDC top-up`);

  // After "Stop protection" the vault holds trading rights again. The keeper has
  // no say any more: stand down instead of sending orders Phoenix would reject.
  if (obs.delegatedToKeeper === false)
    return { targetShortSol: obs.currentShortSol, alerts, action: { kind: "hold", reason: "trading rights revoked; standing down" } };

  const protectedSol = Math.max(0, obs.protectedSol);
  const target = stepAside ? 0 : toLots(protectedSol * Math.min(Math.max(cfg.hedgeRatio, 0), 1), cfg.lot);
  const current = obs.currentShortSol;

  if (current < 0) {
    // A long must never exist; close it with a reduce-only buy... of the long side = sell.
    const size = toLots(Math.min(-current, protectedSol || -current), cfg.lot);
    return { targetShortSol: target, alerts: [...alerts, "Unexpected LONG position found"],
      action: size > 0 ? { kind: "order", side: "short", sizeSol: size, reduceOnly: true, reason: "flatten unexpected long" } : { kind: "hold", reason: "long below one lot" } };
  }

  const diff = target - current;
  const band = target > 0 ? cfg.bandFraction * target : 0;
  if (Math.abs(diff) < cfg.lot / 2 || (target > 0 && Math.abs(diff) <= band))
    return { targetShortSol: target, alerts, action: { kind: "hold", reason: "within band" } };

  if (diff > 0) {
    const size = toLots(Math.min(diff, protectedSol - current), cfg.lot);
    if (size <= 0) return { targetShortSol: target, alerts, action: { kind: "hold", reason: "below one lot" } };
    return { targetShortSol: target, alerts, action: { kind: "order", side: "short", sizeSol: size, reduceOnly: false, reason: `grow short ${current} → ${target}` } };
  }
  const size = toLots(Math.min(-diff, current), cfg.lot);
  if (size <= 0) return { targetShortSol: target, alerts, action: { kind: "hold", reason: "below one lot" } };
  return { targetShortSol: target, alerts, action: { kind: "order", side: "cover", sizeSol: size, reduceOnly: true, reason: `shrink short ${current} → ${target}` } };
};
