"use client";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { Transaction } from "@solana/web3.js";
import { useCallback, useEffect, useState } from "react";
import { shortAddr, type Snapshot } from "@/lib/model";
import { usdcDebtRatio } from "@cairn/lib/hedge";

const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const toB64 = (b: Uint8Array) => { let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s); };

type Action = "register" | "propose" | "approve" | "execute" | "stop" | "withdraw" | "topup";
interface Line { text: string; risky: boolean }
interface Proposal { index: string; status: string; approvals: string[]; threshold: number; summary: Line[] }
interface Review { action: Action; tx: string; summary: Line[]; index?: string }
type Status =
  | { kind: "idle" }
  | { kind: "busy"; text: string }
  | { kind: "done"; text: string; signature: string }
  | { kind: "error"; text: string };

const ACTION_LABEL: Record<Action, string> = {
  register: "Register vault", propose: "Propose protection", approve: "Approve", execute: "Execute",
  stop: "Propose stop", withdraw: "Propose withdrawal", topup: "Propose USDC top-up",
};
const DONE_LABEL: Record<Action, string> = {
  register: "Vault registered on Phoenix.", propose: "Proposal created and approved by you.",
  approve: "Approved.", execute: "Executed. The vault signed its instructions on-chain.",
  stop: "Stop proposal created and approved by you. It takes effect once your threshold approves and someone executes it.",
  withdraw: "Withdrawal proposal created and approved by you. It takes effect once executed.",
  topup: "Top-up proposal created and approved by you. The debt goes down once it's executed.",
};

/** The Protect flow: a real sequence, so it is numbered. Members sign in their own wallet. */
export function ProtectSteps({ snap, onChanged }: { snap: Snapshot; onChanged: () => void }) {
  const { publicKey, signTransaction, connected } = useWallet();
  const { setVisible } = useWalletModal();
  const [amount, setAmount] = useState("");
  const [topUp, setTopUp] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [proposals, setProposals] = useState<Proposal[]>([]);

  const ms = snap.multisig?.address;
  const h = snap.hedge;
  const isMember = !!publicKey && !!snap.multisig?.members.includes(publicKey.toBase58());
  const registered = !!h?.registered;
  const deposited = (h?.protectedSol ?? 0) > 0;
  const shorted = (h?.shortSol ?? 0) > 0;
  const pending = proposals.filter((p) => p.status === "Active" || p.status === "Approved");
  // Unknown authority (chain read failed): assume the keeper still trades if SOL is deposited.
  const keeperHasRights = h?.tradingAuthority ? h.tradingAuthority !== snap.vault?.address : deposited;
  const debtUsd = Math.max(0, -(h?.quoteCollateralUsd ?? 0));
  const debtRatio = h ? usdcDebtRatio(h.quoteCollateralUsd, h.protectedSol, snap.market.markPrice) : 0;
  // Cents of debt from funding are normal; offer the top-up once it matters.
  const showTopUp = registered && debtUsd > 0.01 && (debtUsd >= 1 || !Number.isFinite(debtRatio) || debtRatio >= 0.1);

  const loadProposals = useCallback(async () => {
    if (!ms) return setProposals([]);
    try {
      const res = await fetch(`/api/proposals?multisig=${encodeURIComponent(ms)}`, { cache: "no-store" });
      if (res.ok) setProposals(((await res.json()) as { proposals: Proposal[] }).proposals);
    } catch { /* keep the last list */ }
  }, [ms]);
  useEffect(() => { void loadProposals(); }, [loadProposals, snap.at]);

  const build = async (action: Action, extra: { sol?: number; usdc?: number; index?: string } = {}) => {
    if (!publicKey || !ms) return setVisible(true);
    setStatus({ kind: "busy", text: "Preparing the transaction…" });
    setReview(null);
    try {
      const res = await fetch("/api/protect", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, multisig: ms, wallet: publicKey.toBase58(), ...extra }),
      });
      const body = await res.json();
      if (!res.ok) return setStatus({ kind: "error", text: body.error });
      setReview({ action, tx: body.tx, summary: body.summary, index: body.index ?? extra.index });
      setStatus({ kind: "idle" });
    } catch {
      setStatus({ kind: "error", text: "Couldn't reach the Cairn server. Check your connection and try again." });
    }
  };

  const signAndSend = async () => {
    if (!review || !signTransaction || !publicKey) return;
    try {
      setStatus({ kind: "busy", text: "Waiting for your wallet…" });
      const signed = await signTransaction(Transaction.from(fromB64(review.tx)));
      setStatus({ kind: "busy", text: "Sending to Solana…" });
      const res = await fetch("/api/send", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tx: toB64(signed.serialize({ requireAllSignatures: false, verifySignatures: false })),
          kind: review.action === "register" ? "register" : "standard",
          multisig: ms, wallet: publicKey.toBase58(),
        }),
      });
      const body = await res.json();
      if (!res.ok) return setStatus({ kind: "error", text: body.error });
      setStatus({ kind: "done", text: DONE_LABEL[review.action], signature: body.signature });
      setReview(null);
      onChanged();
      void loadProposals();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setStatus({ kind: "error", text: /reject|denied|cancel/i.test(msg) ? "You declined in your wallet. Nothing was sent." : `Signing failed: ${msg}` });
    }
  };

  const steps = [
    { title: "Register the vault on Phoenix", done: registered,
      body: "The vault becomes a Phoenix trader. Any wallet can pay the fee of about 0.028 SOL; the vault itself doesn't sign." },
    { title: "Propose: deposit SOL and delegate trading", done: deposited || pending.length > 0,
      body: "One Squads proposal moves SOL from the vault into its own Phoenix account and lets the Cairn keeper trade, but not withdraw." },
    { title: "Members approve and execute", done: deposited,
      body: `Your usual threshold applies${snap.multisig ? ` (${snap.multisig.threshold} of ${snap.multisig.members.length})` : ""}. Approve here or in the Squads app.` },
    { title: "Keeper opens the short", done: shorted,
      body: "A short SOL perp the same size as the deposit. From then on, a falling SOL price no longer shortens your runway." },
  ];
  const busy = status.kind === "busy";
  const allDone = !!ms && steps.every((st) => st.done);

  // Unwind: shown once anything is at stake on Phoenix.
  const showUnwind = registered && (deposited || shorted || keeperHasRights);
  const stopped = !shorted && !keeperHasRights;
  // Mid-unwind (stopped, SOL still on Phoenix) the Protect steps have no "next".
  const next = stopped && deposited ? -1 : steps.findIndex((s) => !s.done);
  const shortText = (h?.shortSol ?? 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const unwind = [
    { title: "Stop protection", done: stopped,
      body: `One proposal takes trading rights back from the keeper, then buys back the short${shorted ? ` of ${shortText} SOL` : ""} at market. After that, a fall in SOL shortens your runway again.` },
    { title: "Withdraw SOL to the vault", done: stopped && !deposited,
      body: debtUsd > 0.01
        ? `The vault's Phoenix account owes $${debtUsd.toFixed(2)} in USDC from short losses or funding. Phoenix keeps SOL back until that is settled.`
        : "A second proposal moves the SOL from the vault's Phoenix account back into the vault. The keeper can't do this; only your multisig can." },
  ];
  const unwindNext = unwind.findIndex((s) => !s.done);
  const unwindAction = (i: number) => {
    if (i !== unwindNext) return null;
    if (!connected) return <button type="button" className="btn btn-quiet" onClick={() => setVisible(true)}>Connect wallet</button>;
    if (!isMember) return <p className="small muted">Connect a member wallet to propose.</p>;
    if (i === 0) return <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => build("stop")}>Review stop proposal</button>;
    return <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => build("withdraw")}>Review withdrawal</button>;
  };

  const actionFor = (i: number) => {
    if (!ms || i !== next) return null;
    if (!connected) return <button type="button" className="btn" onClick={() => setVisible(true)}>Connect wallet</button>;
    if (i === 0) return <button type="button" className="btn" disabled={busy} onClick={() => build("register")}>Register vault</button>;
    if (i === 1) {
      if (!isMember) return <p className="small muted">Connect a member wallet to propose.</p>;
      const max = Math.max(0, (snap.vault?.sol ?? 0) - 0.01);
      return (
        <form className="amount" onSubmit={(e) => { e.preventDefault(); void build("propose", { sol: Number(amount) }); }}>
          <label htmlFor="protect-sol">SOL to protect</label>
          <div className="amount-row">
            <input id="protect-sol" inputMode="decimal" value={amount} placeholder={max > 0 ? max.toFixed(2) : "0"}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} />
            <button type="button" className="link" onClick={() => setAmount(max.toFixed(2))} disabled={max <= 0}>Max</button>
          </div>
          <button type="submit" className="btn" disabled={busy || !(Number(amount) > 0)}>Review proposal</button>
        </form>
      );
    }
    return null;
  };

  const setupList = (
    <ol>
      {steps.map((s, i) => (
        <li key={s.title} className={s.done ? "step done" : i === next && ms ? "step current" : "step"}>
          <span className="step-num" aria-hidden>{i + 1}</span>
          <div>
            <h3>{s.title}{s.done && <span className="done-tag">Done</span>}</h3>
            <p>{s.body}</p>
            {actionFor(i)}
          </div>
        </li>
      ))}
    </ol>
  );

  return (
    <section className="steps" aria-labelledby="steps-title">
      <h2 id="steps-title">{allDone ? "Manage protection" : "Protect a treasury"}</h2>
      {!ms && <p className="muted">Paste your multisig address above to see where your treasury is in these steps.</p>}
      {allDone ? (
        <details className="more setup-more">
          <summary>Protection is on. All {steps.length} setup steps done</summary>
          {setupList}
        </details>
      ) : setupList}

      {showTopUp && (
        <div className="unwind topup">
          <h3 className="unwind-title">Pay down USDC debt</h3>
          <p className="muted small">
            The vault&apos;s Phoenix account owes ${debtUsd.toFixed(2)} in USDC from short losses or funding. One proposal moves USDC from
            the vault into that account. The vault holds {(snap.vault?.usdc ?? 0).toLocaleString("en-US", { maximumFractionDigits: 2 })} USDC.
          </p>
          {isMember ? (
            <form className="amount" onSubmit={(e) => { e.preventDefault(); void build("topup", { usdc: Number(topUp) }); }}>
              <label htmlFor="topup-usdc">USDC to add</label>
              <div className="amount-row">
                <input id="topup-usdc" inputMode="decimal" value={topUp} placeholder={Math.ceil(debtUsd).toString()}
                  onChange={(e) => setTopUp(e.target.value.replace(/[^0-9.]/g, ""))} />
                <button type="button" className="link" onClick={() => setTopUp(Math.min(Math.ceil(debtUsd), Math.floor(snap.vault?.usdc ?? 0)).toString())}>Cover the debt</button>
              </div>
              <button type="submit" className="btn btn-quiet" disabled={busy || !(Number(topUp) > 0)}>Review top-up</button>
            </form>
          ) : (
            <p className="small muted">{connected ? "Connect a member wallet to propose." : <button type="button" className="btn btn-quiet" onClick={() => setVisible(true)}>Connect wallet</button>}</p>
          )}
        </div>
      )}

      {showUnwind && (
        <div className="unwind">
          <h3 className="unwind-title">Stop protection and withdraw</h3>
          <p className="muted small">Each step is a Squads proposal with your usual threshold. Nothing changes until it&apos;s executed.</p>
          <ol>
            {unwind.map((s, i) => (
              <li key={s.title} className={s.done ? "step done" : i === unwindNext ? "step current" : "step"}>
                <span className="step-num" aria-hidden>{i + 1}</span>
                <div>
                  <h3>{s.title}{s.done && <span className="done-tag">Done</span>}</h3>
                  <p>{s.body}</p>
                  {unwindAction(i)}
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}

      {pending.length > 0 && (
        <div className="proposals">
          <div className="proposals-head">
            <h3>Waiting for approval</h3>
            {ms && <CopyMemberLink multisig={ms} />}
          </div>
          <p className="small muted">Approvals in the Squads app count too. This list updates on its own.</p>
          <ul>
            {pending.map((p) => {
              const mine = !!publicKey && p.approvals.includes(publicKey.toBase58());
              const risky = p.summary.some((l) => l.risky);
              return (
                <li key={p.index} className="proposal">
                  <div className="proposal-head">
                    <strong>Proposal #{p.index}</strong>
                    <span className="muted">{p.approvals.length} of {p.threshold} approvals{p.status === "Approved" ? ", ready to execute" : ""}</span>
                  </div>
                  <ul className="plain">{p.summary.map((l) => <li key={l.text} className={l.risky ? "risky" : ""}>{l.text}</li>)}</ul>
                  {isMember && p.status === "Active" && !mine && (
                    <button type="button" className="btn" disabled={busy} onClick={() => build("approve", { index: p.index })}>{risky ? "Review and approve" : "Approve"}</button>
                  )}
                  {isMember && p.status === "Active" && mine && <p className="small muted">You approved. Waiting for {p.threshold - p.approvals.length} more.</p>}
                  {isMember && p.status === "Approved" && (
                    <button type="button" className="btn" disabled={busy} onClick={() => build("execute", { index: p.index })}>Execute</button>
                  )}
                  {!isMember && <p className="small muted">Members approve with their own wallet.</p>}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {review && (
        <div className="review" role="dialog" aria-labelledby="review-title">
          <h3 id="review-title">You&apos;re about to sign</h3>
          <ul className="plain">{review.summary.map((l) => <li key={l.text} className={l.risky ? "risky" : ""}>{l.text}</li>)}</ul>
          {review.summary.some((l) => l.risky) && <p className="risky-note">Some of this isn&apos;t a standard Cairn step. Check it in the Squads app before you sign.</p>}
          <div className="review-actions">
            <button type="button" className="btn" disabled={busy} onClick={signAndSend}>Sign in wallet</button>
            <button type="button" className="link" disabled={busy} onClick={() => { setReview(null); setStatus({ kind: "idle" }); }}>Cancel</button>
          </div>
        </div>
      )}

      {status.kind !== "idle" && (
        <p className={`flow-status ${status.kind}`} role="status">
          {status.text}
          {status.kind === "done" && <> <a href={`https://solscan.io/tx/${status.signature}`} target="_blank" rel="noreferrer">View on Solscan</a></>}
        </p>
      )}

      {connected && publicKey && ms && (
        <p className="muted small">Connected as {shortAddr(publicKey.toBase58())}{isMember ? ", a member of this multisig." : ". This wallet isn't a member; it can register the vault but not propose or approve."}</p>
      )}
      <p className="muted small">Withdrawals always need your multisig. The keeper key can place and cancel orders on the vault&apos;s Phoenix account and nothing else.</p>
    </section>
  );
}

/** Other signers land on this treasury, not the example. */
function CopyMemberLink({ multisig }: { multisig: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const url = `${window.location.origin}/app?multisig=${encodeURIComponent(multisig)}`;
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { window.prompt("Copy this link for the other members:", url); }
  };
  return (
    <button type="button" className="pill pill-outline pill-sm" onClick={() => void copy()} aria-live="polite">
      {copied ? "Link copied" : "Copy link for members"}
    </button>
  );
}
