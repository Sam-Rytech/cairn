"use client";
import { useVisibleInterval } from "@/lib/useVisibleInterval";
import { useWallet } from "@solana/wallet-adapter-react";
import { useCallback, useState } from "react";
import { RULE_LABEL, ruleMessage } from "@cairn/lib/rules";
import { shortAddr } from "@/lib/model";

const ALERT = 0.35; // Cairn alerts members
const CONVERT = 0.5; // Phoenix starts converting SOL collateral to cover USDC debt
const SCALE = 0.7;

/**
 * USDC debt against SOL collateral. Losses on the short and funding paid are
 * settled in USDC; if that debt grows past half the SOL collateral's value,
 * Phoenix sells SOL to cover it, which breaks the hedge.
 */
export function DebtMeter({ ratio }: { ratio: number }) {
  const r = Number.isFinite(ratio) ? Math.max(0, ratio) : SCALE;
  const level = r >= CONVERT ? "danger" : r >= ALERT ? "warn" : "ok";
  const pct = (v: number) => `${(Math.min(v, SCALE) / SCALE) * 100}%`;
  const text = !Number.isFinite(ratio) ? "No SOL collateral" : `${(r * 100).toFixed(r < 0.1 ? 1 : 0)}%`;
  return (
    <div className="debt">
      <div className="debt-head">
        <span id="debt-label">USDC debt vs SOL collateral</span>
        <strong className={`debt-value ${level}`}>{text}</strong>
      </div>
      <div className="debt-track" role="meter" aria-labelledby="debt-label" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(r * 100)}>
        <div className={`debt-fill ${level}`} style={{ width: pct(r) }} />
        <span className="debt-mark" style={{ left: pct(ALERT) }} />
        <span className="debt-mark danger" style={{ left: pct(CONVERT) }} />
      </div>
      <div className="debt-scale" aria-hidden>
        <span style={{ left: pct(ALERT) }}>35% alert</span>
        <span style={{ left: pct(CONVERT) }}>50% SOL sold</span>
      </div>
      <p className="small muted">
        {level === "ok" && "Short losses and funding are settled in USDC. Cairn alerts members at 35%."}
        {level === "warn" && "Above Cairn's alert line. Propose a USDC top-up (below) before it reaches 50%."}
        {level === "danger" && "Phoenix may sell SOL collateral to cover the debt, which shrinks the protected amount. Propose a USDC top-up now (below)."}
      </p>
    </div>
  );
}

type Rule = "always" | "whenPaid";
interface Health {
  reachable: boolean; ok?: boolean; live?: boolean; vault?: string; keeper?: string;
  rule?: Rule; ruleSetBy?: string | null; ruleSetAt?: string | null; alertsWebhook?: boolean;
  lastAt?: string | null; lastError?: string | null;
  lastAction?: { kind: string; side?: string; sizeSol?: number; reason?: string } | null;
  alerts?: string[];
}

const HOLD_TEXT: Record<string, string> = {
  "within band": "the short matches the protected SOL",
  "below one lot": "the gap is smaller than Phoenix's 0.01 SOL minimum",
  "long below one lot": "a tiny long is below Phoenix's minimum",
  "trading rights revoked; standing down": "members took trading rights back, so it stands down",
};

const RULE_HELP: Record<Rule, string> = {
  always: "Keep the short open whatever funding costs.",
  whenPaid: "Close the short if holding it costs more than 10% a year (24-hour average). Reopen once the cost drops below 5%.",
};

const ago = (iso: string) => {
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  return s < 90 ? `${s} s ago` : s < 5400 ? `${Math.round(s / 60)} min ago` : s < 172_800 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86_400)} days ago`;
};
const toB64 = (b: Uint8Array) => { let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s); };

/** Is the keeper running, is it watching this vault, and which rule does it follow? */
export function KeeperHealth({ vault, multisig, members }: { vault: string | null; multisig?: string | null; members?: string[] }) {
  const { publicKey, signMessage, connected } = useWallet();
  const [h, setH] = useState<Health | null>(null);
  const [ruleStatus, setRuleStatus] = useState<{ kind: "idle" | "busy" | "error" | "done"; text?: string }>({ kind: "idle" });

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/keeper", { cache: "no-store" });
      setH((await res.json()) as Health);
    } catch { setH({ reachable: false }); }
  }, []);
  useVisibleInterval(load, 30_000);

  if (!h) return <div className="keeper"><span className="dot-status idle" aria-hidden />Checking the keeper…</div>;
  if (!h.reachable) {
    return (
      <div className="keeper">
        <span className="dot-status down" aria-hidden />
        <div><strong>Keeper not reachable.</strong> <span className="muted">No orders are being placed. An open short stays open and protected; nothing is rebalanced until it&apos;s back.</span></div>
      </div>
    );
  }
  const other = !!vault && h.vault !== vault;
  const a = h.lastAction;
  const lastText = h.lastError
    ? (/not a Phoenix trader/i.test(h.lastError) ? "This vault isn't registered on Phoenix yet, so there's nothing to manage" : `Its last check failed: ${h.lastError.replace(/\.$/, "")}`)
    : a?.kind === "order" ? `Last action: ${a.side === "short" ? "grew" : "reduced"} the short by ${a.sizeSol} SOL`
    : a?.kind === "hold" ? `Last check: no change needed${a.reason ? ` (${HOLD_TEXT[a.reason] ?? a.reason})` : ""}` : "First check is running";
  const [title, dot] = other ? ["Keeper is watching a different vault", "down"]
    : h.lastError ? ["Keeper running, but it couldn't act", "warn"]
    : !h.lastAt ? ["Keeper starting", "idle"]
    : h.ok ? ["Keeper running", "up"] : ["Keeper behind schedule", "down"];

  const rule: Rule = h.rule ?? "always";
  const isMember = !!publicKey && !!members?.includes(publicKey.toBase58());
  const canChange = !other && !!multisig && isMember && !!signMessage;

  const changeRule = async (next: Rule) => {
    if (!canChange || next === rule || !publicKey || !signMessage || !multisig) return;
    setRuleStatus({ kind: "busy", text: "Sign the rule change in your wallet. It moves no funds." });
    try {
      const message = ruleMessage({ multisig, rule: next, issuedAt: new Date().toISOString() });
      const signature = await signMessage(new TextEncoder().encode(message));
      setRuleStatus({ kind: "busy", text: "Sending to the keeper…" });
      const res = await fetch("/api/keeper/rule", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ message, signature: toB64(signature), signer: publicKey.toBase58() }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) return setRuleStatus({ kind: "error", text: body.error ?? "The keeper refused the change." });
      setRuleStatus({ kind: "done", text: `Rule set to ${RULE_LABEL[next]}.` });
      void load();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setRuleStatus({ kind: "error", text: /reject|denied|cancel/i.test(msg) ? "You declined in your wallet. The rule didn't change." : `Signing failed: ${msg}` });
    }
  };

  return (
    <div className="keeper">
      <span className={`dot-status ${dot}`} aria-hidden />
      <div className="keeper-body">
        <strong>{title}</strong>
        {" "}<span className="note">{h.live ? "Live" : "Simulating"}</span>
        <p className="small muted">
          {other ? `It watches ${shortAddr(h.vault!)}, not this one.` : <>{lastText}{h.lastAt ? `, ${ago(h.lastAt)}` : ""}.</>}
          {" "}Key {shortAddr(h.keeper ?? "")}.
        </p>
        {!other && h.alerts && h.alerts.length > 0 && <ul className="plain">{h.alerts.map((t) => <li key={t} className="risky">{t}</li>)}</ul>}

        {!other && (
          <details className="more rule-more" open={ruleStatus.kind !== "idle" || undefined}>
          <summary>Rule: {RULE_LABEL[rule]}</summary>
          <fieldset className="rule" disabled={ruleStatus.kind === "busy"}>
            <div className="rule-options" role="radiogroup" aria-label="Keeper rule">
              {(["always", "whenPaid"] as Rule[]).map((r) => (
                <button key={r} type="button" role="radio" aria-checked={rule === r}
                  className={rule === r ? "rule-option on" : "rule-option"}
                  disabled={!canChange && rule !== r}
                  onClick={() => void changeRule(r)}>
                  {RULE_LABEL[r]}
                </button>
              ))}
            </div>
            <p className="small muted">{RULE_HELP[rule]}</p>
            <p className="small muted">
              {!connected ? "Connect a member wallet to change it. "
                : !isMember ? "Only multisig members can change it. "
                : !signMessage ? "This wallet can't sign messages. "
                : "Any one member can change it by signing a message; no funds move. "}
              {h.ruleSetBy && h.ruleSetAt ? `Last set by ${shortAddr(h.ruleSetBy)}, ${ago(h.ruleSetAt)}. ` : ""}
              {h.alertsWebhook ? "Alerts also go to your team chat." : "Alerts show here only."}
            </p>
            {ruleStatus.kind !== "idle" && <p className={`flow-status ${ruleStatus.kind === "busy" ? "" : ruleStatus.kind}`} role="status">{ruleStatus.text}</p>}
          </fieldset>
          </details>
        )}
      </div>
    </div>
  );
}
