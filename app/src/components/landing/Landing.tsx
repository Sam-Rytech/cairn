"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { fitText, scrollToTarget, startScroll, watchReveals } from "@/lib/scroll";
import { CairnMark } from "../CairnMark";
import { Crash } from "./Crash";
import { content } from "./content";
import "./landing.css";

type Market = { markPrice: number; aprToShorts: number };
const FALLBACK_PRICE = 60;

export function Landing() {
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const word = useRef<HTMLSpanElement>(null);
  const [market, setMarket] = useState<Market | null>(null);
  const [ms, setMs] = useState("");

  useEffect(() => {
    // Old links pointed the treasury view at "/?multisig=…"; it lives at /app now.
    const q = new URLSearchParams(window.location.search).get("multisig");
    if (q) { router.replace(`/app?multisig=${encodeURIComponent(q)}`); return; }
    const stop = startScroll();
    const unreveal = root.current ? watchReveals(root.current) : () => {};
    const unfit = word.current ? fitText(word.current) : () => {};
    fetch("/api/treasury", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { market?: Market } | null) => { if (b?.market) setMarket(b.market); })
      .catch(() => {});
    return () => { stop(); unreveal(); unfit(); };
  }, [router]);

  const go = (e: React.FormEvent) => {
    e.preventDefault();
    const v = ms.trim();
    router.push(v ? `/app?multisig=${encodeURIComponent(v)}` : "/app");
  };
  const jump = (sel: string) => (e: React.MouseEvent) => { e.preventDefault(); scrollToTarget(sel); };

  const h = content.hero;
  const price = market?.markPrice ?? FALLBACK_PRICE;
  const apr = market?.aprToShorts;
  return (
    <div ref={root} className="landing">
      <header className="hero">
        <nav className="nav" aria-label="Main">
          <Link href="/" className="brand"><CairnMark className="brand-mark" />Cairn</Link>
          <div className="nav-links">
            <a href="#how" onClick={jump("#how")}>{content.nav.how}</a>
            <a href="#safety" onClick={jump("#safety")}>{content.nav.safety}</a>
          </div>
          <Link href="/app" className="pill pill-light pill-sm">{content.nav.open}</Link>
        </nav>

        <div className="hero-body">
          <div className="hero-copy">
            <p className="eyebrow eyebrow-light hero-in" style={{ "--i": 0 } as React.CSSProperties}>{h.eyebrow}</p>
            <h1 className="hero-title hero-in" style={{ "--i": 1 } as React.CSSProperties}>
              {h.titleStart} <em>{h.titleSerif}</em>
            </h1>
            <p className="hero-sub hero-in" style={{ "--i": 2 } as React.CSSProperties}>{h.sub}</p>
            <div className="hero-actions hero-in" style={{ "--i": 3 } as React.CSSProperties}>
              <Link href="/app" className="pill pill-light">{h.primary}</Link>
              <a href="#crash" className="pill pill-ghost" onClick={jump("#crash")}>{h.secondary} <span aria-hidden>↓</span></a>
            </div>
          </div>
          <CairnMark className="hero-mark" />
        </div>

        <dl className="hero-readouts" aria-label="Live from Phoenix">
          <div><dt>SOL-PERP</dt><dd>{market ? `$${market.markPrice.toFixed(2)}` : "—"}</dd></div>
          <div><dt>Funding to shorts</dt><dd>{apr == null ? "—" : `${apr >= 0 ? "+" : "−"}${Math.abs(apr * 100).toFixed(1)}% a year`}</dd></div>
          <div><dt>Runs on</dt><dd>Squads v4 · Phoenix</dd></div>
        </dl>
      </header>

      <main>
        <Crash price={price} />

        <section id="how" className="how" aria-labelledby="how-title">
          <p className="eyebrow" data-reveal>{content.how.eyebrow}</p>
          <h2 id="how-title" className="section-title" data-reveal>{content.how.title}</h2>
          <ol className="how-steps">
            {content.how.steps.map((s, i) => (
              <li key={s.title} className="card how-step" data-reveal style={{ "--i": i } as React.CSSProperties}>
                <span className="how-num">0{i + 1}</span>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </li>
            ))}
          </ol>
          <p className="how-stop" data-reveal>{content.how.stop}</p>
        </section>

        <section id="safety" className="safety" aria-labelledby="safety-title">
          <div className="safety-inner">
            <p className="eyebrow eyebrow-light" data-reveal>{content.safety.eyebrow}</p>
            <h2 id="safety-title" className="section-title" data-reveal>{content.safety.title}</h2>
            <div className="safety-cols">
              {[content.safety.can, content.safety.cannot].map((col, i) => (
                <div key={col.label} className={`safety-col${i ? " cannot" : ""}`} data-reveal style={{ "--i": i } as React.CSSProperties}>
                  <h3>{col.label}</h3>
                  <ul>{col.items.map((t) => <li key={t}>{t}</li>)}</ul>
                </div>
              ))}
            </div>
            <div className="safety-proof" data-reveal>
              <h3 className="eyebrow eyebrow-light">{content.safety.proof}</h3>
              <ul>
                {content.safety.links.map((l) => (
                  <li key={l.href}><a href={l.href} target="_blank" rel="noreferrer">{l.label} <span aria-hidden>↗</span></a></li>
                ))}
                <li>{content.safety.refused}</li>
              </ul>
              <p className="safety-honest">{content.safety.honest}</p>
            </div>
          </div>
        </section>

        <section className="closing" aria-labelledby="closing-title">
          <h2 id="closing-title" className="section-title" data-reveal>{content.closing.title}</h2>
          <form className="closing-form" onSubmit={go} data-reveal>
            <label htmlFor="landing-ms">{content.closing.label}</label>
            <div className="closing-row">
              <input id="landing-ms" value={ms} onChange={(e) => setMs(e.target.value)} placeholder={content.closing.placeholder} spellCheck={false} autoComplete="off" />
              <button type="submit" className="pill pill-solid">{content.closing.submit}</button>
            </div>
            <Link href="/app" className="text-link">{content.closing.example} →</Link>
          </form>
          <div className="wordmark-wrap" aria-hidden><span ref={word} className="wordmark-fit">CAIRN</span></div>
        </section>
      </main>

      <footer className="foot">
        <span>{content.footer.built}</span>
        <a href={content.footer.codeHref} target="_blank" rel="noreferrer">{content.footer.code} ↗</a>
      </footer>
    </div>
  );
}
