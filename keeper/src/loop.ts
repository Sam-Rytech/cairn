// Keeper service: tick every KEEPER_INTERVAL_MS (default 60 s), append events
// to keeper/events.jsonl, serve GET /health, GET /events and POST /rule on PORT.
// Sends real orders only when KEEPER_LIVE=1; otherwise simulates.
//
// POST /rule {message, signature (base64), signer}: a multisig member's
// wallet-signed rule change ("Always protect" / "Protect when paid"), checked
// against the multisig's members on-chain. Saved to keeper/rule.json.
//
// KEEPER_ALERT_WEBHOOK (optional): Discord- or Slack-style webhook URL. The
// keeper posts when an alert first appears (debt guard, stepping aside, …) and
// repeats an active alert at most every 6 hours.
import { Connection, PublicKey } from "@solana/web3.js";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { RPC_URL, ROOT, RULE_LABEL, RuleError, checkGuard, env, getVaultPda, loadKeeperKeypair, newGuard, recordOrder, verifyRuleChange, type FundingRule } from "@cairn/lib";
import { keeperConfigFromEnv, runTick, type TickEvent } from "./tickCore.js";

const interval = Number(process.env.KEEPER_INTERVAL_MS ?? 60_000);
const live = process.env.KEEPER_LIVE === "1";
const logFile = path.join(ROOT, "keeper", "events.jsonl");
const ruleFile = path.join(ROOT, "keeper", "rule.json");
const connection = new Connection(RPC_URL(), "confirmed");
const multisigPda = new PublicKey(env("MULTISIG_PDA"));
const vault = getVaultPda(multisigPda, 0);
const keeper = loadKeeperKeypair();
const webhook = process.env.KEEPER_ALERT_WEBHOOK;

interface RuleState { rule: FundingRule; setBy: string | null; setAt: string | null; issuedAt: string | null }
const loadRule = (): RuleState => {
  try {
    const r = JSON.parse(fs.readFileSync(ruleFile, "utf8")) as RuleState;
    if (r.rule === "always" || r.rule === "whenPaid") return r;
  } catch { /* first run: fall back to env */ }
  return { rule: keeperConfigFromEnv().fundingRule, setBy: null, setAt: null, issuedAt: null };
};
let rule = loadRule();

const recent: TickEvent[] = [];
let lastOrderAt = 0;
let running = false;
// Order-confirmation guard: no new order until Phoenix shows the last one; halts on
// an order that never shows up or more than 4 orders an hour (restart to clear).
const guard = newGuard();

// ---- alerts -------------------------------------------------------------
const alertKind = (t: string) =>
  t.startsWith("Trading halted") ? "halted" : t.startsWith("Waiting for Phoenix") ? "waiting" : t.startsWith("USDC debt") ? "debt" : t.startsWith("Stepping aside") ? "aside" : /nearing/.test(t) ? "nearing" : /LONG/.test(t) ? "long" : t;
const lastSent = new Map<string, number>();
const notify = async (ev: TickEvent) => {
  const alerts = ev.decision?.alerts ?? [];
  const active = new Set(alerts.map(alertKind));
  for (const k of [...lastSent.keys()]) if (!active.has(k)) lastSent.delete(k); // cleared: alert again next time
  if (!webhook) return;
  for (const text of alerts) {
    const k = alertKind(text);
    const prev = lastSent.get(k);
    if (prev && Date.now() - prev < 6 * 3_600_000) continue;
    lastSent.set(k, Date.now());
    const content = `Cairn keeper · vault ${vault.toBase58().slice(0, 4)}…${vault.toBase58().slice(-4)}: ${text}`;
    try {
      await fetch(webhook, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content, text: content }), signal: AbortSignal.timeout(5000) });
    } catch (e) {
      console.log(`alert webhook failed: ${e instanceof Error ? e.message : e}`);
    }
  }
};

const record = (ev: TickEvent) => {
  recent.push(ev);
  if (recent.length > 500) recent.shift();
  fs.appendFileSync(logFile, JSON.stringify(ev) + "\n");
  const a = ev.decision?.action;
  console.log(`${ev.at} ${ev.ok ? "ok " : "ERR"} rule=${rule.rule} mark=${ev.markPrice ?? "?"} protected=${ev.protectedSol ?? "?"} short=${ev.shortSol ?? "?"} ` +
    `${a ? (a.kind === "order" ? `${a.side} ${a.sizeSol}` : `hold(${a.reason})`) : ""}${ev.tx ? ` tx=${ev.tx}` : ""}${ev.simulated ? ` sim=${ev.simulated}` : ""}` +
    `${ev.blocked ? ` blocked=${ev.blocked}` : ""}${ev.error ? ` error=${ev.error}` : ""}${ev.decision?.alerts.length ? ` alerts=${ev.decision.alerts.join(" | ")}` : ""}`);
  void notify(ev);
};

const tick = async () => {
  if (running) return; // never overlap ticks
  running = true;
  try {
    // After a live order, wait one full interval so Phoenix state reflects the fill
    // before deciding again (avoids double orders).
    const cooling = live && Date.now() - lastOrderAt < interval;
    const ev = await runTick({
      connection, vault, keeper, live: live && !cooling, cfg: { ...keeperConfigFromEnv(), fundingRule: rule.rule },
      guard: (shortNow) => checkGuard(guard, shortNow, Date.now()),
      onOrderSent: (before, expected, tx) => recordOrder(guard, before, expected, tx, Date.now()),
    });
    if (ev.tx) lastOrderAt = Date.now();
    record(ev);
  } finally {
    running = false;
  }
};

// ---- http ----------------------------------------------------------------
const send = (res: http.ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "content-type" });
  res.end(JSON.stringify(body));
};

const readBody = (req: http.IncomingMessage) =>
  new Promise<string>((resolve, reject) => {
    let s = "";
    req.on("data", (d) => { s += d; if (s.length > 8192) { reject(new Error("too large")); req.destroy(); } });
    req.on("end", () => resolve(s));
    req.on("error", reject);
  });

const setRule = async (req: http.IncomingMessage, res: http.ServerResponse) => {
  let body: { message?: string; signature?: string; signer?: string };
  try { body = JSON.parse(await readBody(req)); } catch { return send(res, 400, { error: "Bad request." }); }
  try {
    const change = await verifyRuleChange(
      connection,
      { message: String(body.message ?? ""), signature: Uint8Array.from(Buffer.from(String(body.signature ?? ""), "base64")), signer: String(body.signer ?? "") },
      multisigPda,
      rule.issuedAt,
    );
    rule = { rule: change.rule, setBy: change.signer, setAt: new Date().toISOString(), issuedAt: change.issuedAt };
    fs.writeFileSync(ruleFile, JSON.stringify(rule, null, 2));
    fs.appendFileSync(logFile, JSON.stringify({ at: rule.setAt, kind: "rule", rule: rule.rule, setBy: rule.setBy }) + "\n");
    console.log(`${rule.setAt} rule → ${RULE_LABEL[rule.rule]} (signed by ${rule.setBy})`);
    send(res, 200, rule);
    void tick(); // apply right away
  } catch (e) {
    if (e instanceof RuleError) return send(res, 400, { error: e.message });
    console.log(`rule change failed: ${e instanceof Error ? e.message : e}`);
    send(res, 502, { error: "Couldn't check the multisig on Solana just now. Try again." });
  }
};

http.createServer((req, res) => {
  if (req.method === "OPTIONS") return send(res, 204, {});
  if (req.method === "POST" && req.url?.startsWith("/rule")) return void setRule(req, res);
  if (req.url?.startsWith("/events")) return send(res, 200, recent.slice(-100));
  const last = recent.at(-1);
  send(res, 200, {
    ok: !!last?.ok && !guard.halted && Date.now() - Date.parse(last.at) < interval * 3,
    halted: guard.halted,
    live, vault: vault.toBase58(), multisig: multisigPda.toBase58(), keeper: keeper.publicKey.toBase58(),
    rule: rule.rule, ruleSetBy: rule.setBy, ruleSetAt: rule.setAt, alertsWebhook: !!webhook,
    last,
  });
}).listen(Number(process.env.PORT ?? 8787));

console.log(`Cairn keeper ${live ? "LIVE" : "simulate-only"} · vault ${vault.toBase58()} · rule ${RULE_LABEL[rule.rule]} · every ${interval / 1000}s · health :${process.env.PORT ?? 8787}/health`);
await tick();
setInterval(tick, interval);
