"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { fitText, startScroll, watchReveals } from "@/lib/scroll";
import { Crash } from "./Crash";
import { GlassHero } from "./GlassHero";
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

  const price = market?.markPrice ?? FALLBACK_PRICE;
  return (
    <div ref={root} className="landing">
      <GlassHero />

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
