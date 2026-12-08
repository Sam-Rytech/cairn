"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useVisibleInterval } from "@/lib/useVisibleInterval";
import { HedgePanel } from "@/components/HedgePanel";
import { ProtectSteps } from "@/components/ProtectSteps";
import { RunwayTrail } from "@/components/RunwayTrail";
import { WhatIfChart } from "@/components/WhatIfChart";
import Link from "next/link";
import { CairnMark } from "@/components/CairnMark";
import { DEFAULT_BURN, fmtPct, fmtSol, fmtUsd, runwayAt, shortAddr, toViewModel, type Snapshot } from "@/lib/model";

const WalletButton = dynamic(() => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton), { ssr: false });

export default function TreasuryPage() {
  const [input, setInput] = useState("");
  const [multisig, setMultisig] = useState<string | null>(null);
  const [burn, setBurn] = useState(DEFAULT_BURN);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [price, setPrice] = useState<number | null>(null);
  const [priceTouched, setPriceTouched] = useState(false);
  const [share, setShare] = useState(1);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("multisig");
    const saved = q ?? localStorage.getItem("cairn.multisig");
    if (saved) { setMultisig(saved); setInput(saved); }
    const b = Number(localStorage.getItem("cairn.burn"));
    if (b > 0) setBurn(b);
  }, []);

  const load = useCallback(async (ms: string | null) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/treasury${ms ? `?multisig=${encodeURIComponent(ms)}` : ""}`, { cache: "no-store" });
      const body = (await res.json()) as Snapshot;
      if (!res.ok) { setError(body.error ?? "Couldn't load the treasury."); if (res.status < 500) setSnap(null); return; }
      setError(null);
      setSnap(body);
    } catch {
      setError("Couldn't reach the Cairn server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  const poll = useCallback(() => { void load(multisig); }, [multisig, load]);
  useVisibleInterval(poll, 30_000);
  // Follow the live price until the user moves the slider.
  useEffect(() => { if (snap && !priceTouched) setPrice(snap.market.markPrice); }, [snap, priceTouched]);
  const onPrice = (p: number) => { setPrice(p); setPriceTouched(Math.abs(p - (snap?.market.markPrice ?? p)) >= 0.01); };

  const vm = useMemo(() => (snap ? toViewModel(snap, burn) : null), [snap, burn]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const v = input.trim();
    setMultisig(v || null);
    if (v) localStorage.setItem("cairn.multisig", v); else localStorage.removeItem("cairn.multisig");
    const url = new URL(window.location.href);
    if (v) url.searchParams.set("multisig", v); else url.searchParams.delete("multisig");
    window.history.replaceState(null, "", url);
  };

  const r = vm && price != null ? runwayAt(vm, vm.mark) : null;
  const runway = vm && r ? (vm.mode === "unprotected" ? r.unhedgedMonths : r.hedgedMonths) : null;

  return (
    <div className="page">
      <header className="top">
        <Link href="/" className="brand brand-dark"><CairnMark className="brand-mark" />Cairn</Link>
        <form className="ms-form" onSubmit={submit}>
          <label htmlFor="ms" className="sr-only">Squads multisig</label>
          <input id="ms" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Paste a Squads multisig address" spellCheck={false} autoComplete="off" />
          <button type="submit" className="pill pill-solid pill-sm">Load treasury</button>
        </form>
        <WalletButton />
      </header>

      <main>
        {error && <p className="error" role="alert">{error}</p>}
        {snap?.stale && (
          <p className="stale" role="status">
            <strong>Not live.</strong> {snap.stale.reason} Last read at {new Date(snap.at).toLocaleTimeString()}; Cairn keeps retrying every 30 seconds. Treat the numbers below as a snapshot.
          </p>
        )}
        {!snap && loading && <p className="muted loading">Reading prices from Phoenix…</p>}

        {snap && vm && price != null && (
          <>
            <section className="summary" aria-label="Treasury summary">
              <div className="summary-lead">
                <p className="eyebrow">{vm.example ? "Example treasury" : `Vault ${shortAddr(snap.vault!.address)}`}</p>
                <p className="summary-runway"><span>{runway == null || !Number.isFinite(runway) ? "∞" : runway > 0 && runway < 0.1 ? <><span className="runway-lt">&lt;</span>0.1</> : runway.toFixed(1)}</span> months of runway</p>
                <p className="summary-note">
                  {vm.example
                    ? <>{fmtSol(vm.totalSol)}, protected 7 days ago at {fmtUsd(vm.entry)}. Prices and funding are live from Phoenix.</>
                    : <>{fmtSol(snap.vault!.sol)} and {fmtUsd(snap.vault!.usdc)} USDC in the vault, plus {fmtSol(snap.hedge?.protectedSol ?? 0)} on Phoenix. {snap.multisig!.threshold} of {snap.multisig!.members.length} members approve.</>}
                </p>
              </div>
              <dl className="summary-stats">
                <div><dt>SOL now</dt><dd>{fmtUsd(vm.mark)}</dd></div>
                <div><dt>Protected</dt><dd>{vm.mode === "unprotected" ? "None" : fmtPct(vm.protectedShare)}</dd></div>
                <div><dt>Position</dt><dd>{vm.example ? "Example" : snap.hedge?.riskState ? snap.hedge.riskState : "No position"}</dd></div>
                <div>
                  <dt><label htmlFor="burn">Monthly spend</label></dt>
                  <dd className="burn-input">$<input
                    id="burn" type="number" min={1} step={100} value={burn} inputMode="numeric"
                    onChange={(e) => { const v = Math.max(1, Number(e.target.value) || 1); setBurn(v); localStorage.setItem("cairn.burn", String(v)); }}
                  /></dd>
                </div>
              </dl>
            </section>

            <div className="card">
              <RunwayTrail vm={vm} price={price} onPrice={onPrice} share={share} onShare={setShare} />
            </div>

            <div className="split">
              <div className="card"><WhatIfChart history={snap.history} sol={vm.totalSol > 0 ? vm.totalSol : 1} /></div>
              <div className="card"><HedgePanel snap={snap} vm={vm} /></div>
            </div>

            <div className="card">
              <ProtectSteps snap={snap} onChanged={() => void load(multisig)} />
            </div>
            <p className="muted small updated">{snap.stale ? "Last good read" : "Updated"} {new Date(snap.at).toLocaleTimeString()}. Refreshes every 30 seconds.</p>
          </>
        )}
      </main>
    </div>
  );
}
