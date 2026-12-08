"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { fitText, startScroll, watchReveals } from "@/lib/scroll";
import { Crash } from "./Crash";
import { GlassHero } from "./GlassHero";
import { Path } from "./Path";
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

      <main className="body-grid">
        <Crash price={price} />

        <Path>
          <section className="closing" aria-labelledby="closing-title">
            <h2 id="closing-title" className="closing-title" data-reveal>{content.closing.title}</h2>
            <p className="closing-sub" data-reveal>{content.closing.sub}</p>
            <form className="closing-form" onSubmit={go} data-reveal>
              <label htmlFor="landing-ms" className="sr-only">{content.closing.label}</label>
              <div className="closing-row">
                <input id="landing-ms" value={ms} onChange={(e) => setMs(e.target.value)} placeholder={content.closing.placeholder} spellCheck={false} autoComplete="off" />
                <button type="submit" className="arrow-pill arrow-pill-dark">{content.closing.submit}<span className="arrow-dot" aria-hidden>→</span></button>
              </div>
              <Link href="/app" className="text-link">{content.closing.example} →</Link>
            </form>
          </section>
        </Path>
      </main>

      <footer className="foot">
        <div className="foot-row">
          <span>{content.footer.built}</span>
          <span className="foot-links">
            <a href={content.footer.codeHref} target="_blank" rel="noreferrer">{content.footer.code} ↗</a>
            <Link href="/app">{content.footer.open} →</Link>
          </span>
        </div>
        <div className="wordmark-wrap" aria-hidden><span ref={word} className="wordmark-fit">CAIRN</span></div>
      </footer>
    </div>
  );
}
