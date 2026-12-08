"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { fitText, scrollToTarget, startScroll, watchReveals } from "@/lib/scroll";
import { CairnMark } from "../CairnMark";
import { Crash } from "./Crash";
import { GlassHero } from "./GlassHero";
import { Intro } from "./Intro";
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
  // Load progress lives in a ref: the intro reads it every frame, and the page never re-renders for it.
  const loaded = useRef(0);
  const onLoad = useCallback((f: number) => { loaded.current = f; }, []);

  useEffect(() => {
    // Old links pointed the treasury view at "/?multisig=…"; it lives at /app now.
    const q = new URLSearchParams(window.location.search).get("multisig");
    if (q) { router.replace(`/app?multisig=${encodeURIComponent(q)}`); return; }
    const stop = startScroll();
    const unreveal = root.current ? watchReveals(root.current) : () => {};
    const unfit = word.current ? fitText(word.current) : () => {};
    fetch("/api/market")
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { market?: Market } | null) => { if (b?.market) setMarket(b.market); })
      .catch(() => {});
    return () => { stop(); unreveal(); unfit(); };
  }, [router]);

  const jump = (sel: string) => (e: React.MouseEvent) => { e.preventDefault(); scrollToTarget(sel); };

  const go = (e: React.FormEvent) => {
    e.preventDefault();
    const v = ms.trim();
    router.push(v ? `/app?multisig=${encodeURIComponent(v)}` : "/app");
  };

  const price = market?.markPrice ?? FALLBACK_PRICE;
  return (
    <div ref={root} className="landing">
      <Intro progress={loaded} />
      <GlassHero onLoad={onLoad} />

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
        <div className="foot-top">
          <div className="foot-lead">
            <p className="foot-line">{content.footer.line}</p>
            <p className="foot-built">{content.footer.built}</p>
            <Link href="/app" className="arrow-pill arrow-pill-light">{content.footer.open}<span className="arrow-dot" aria-hidden>→</span></Link>
          </div>
          <nav className="foot-cols" aria-label="Footer">
            <div>
              <p className="foot-h">Product</p>
              <ul>
                <li><a href="#how" onClick={jump("#how")}>{content.nav.how}</a></li>
                <li><a href="#safety" onClick={jump("#safety")}>{content.nav.safetyShort}</a></li>
                <li><Link href={content.footer.exampleHref}>{content.footer.example}</Link></li>
              </ul>
            </div>
            <div>
              <p className="foot-h">Project</p>
              <ul>
                <li><a href={content.footer.codeHref} target="_blank" rel="noreferrer">{content.footer.code} ↗</a></li>
                <li><Link href="/app">{content.footer.open}</Link></li>
              </ul>
            </div>
            <div>
              <p className="foot-h">Legal</p>
              <ul>
                <li><Link href="/legal/terms">{content.footer.terms}</Link></li>
                <li><Link href="/legal/privacy">{content.footer.privacy}</Link></li>
                <li><Link href="/legal/cookies">{content.footer.cookies}</Link></li>
              </ul>
            </div>
          </nav>
        </div>
        <div className="wordmark-wrap" aria-hidden><span ref={word} className="wordmark-fit">CAIRN</span></div>
        <div className="foot-bottom">
          <div className="foot-icons">
            <a className="round-btn" href={content.footer.codeHref} target="_blank" rel="noreferrer" aria-label={content.footer.code}>
              <svg viewBox="0 0 16 16" aria-hidden><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" /></svg>
            </a>
            <Link className="round-btn" href="/app" aria-label={content.footer.open}><CairnMark /></Link>
            <button type="button" className="round-btn" onClick={() => scrollToTarget("#hero")} aria-label={content.footer.top}>
              <svg viewBox="0 0 16 16" aria-hidden><path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </div>
          <p className="foot-copy">© 2026 Cairn</p>
          <div className="foot-legal">
            <Link href="/legal/terms">{content.footer.terms}</Link>
            <Link href="/legal/privacy">{content.footer.privacy}</Link>
            <Link className="round-btn cookie-btn" href="/legal/cookies" aria-label="Cookie policy" title="Cairn sets no cookies">
              <svg viewBox="0 0 24 24" aria-hidden><path d="M21.6 12.3a3.2 3.2 0 0 1-3.9-3.1 3.2 3.2 0 0 1-3.6-3.6A3.2 3.2 0 0 1 11.7 2.4 9.8 9.8 0 1 0 21.6 12.3Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /><circle cx="8.2" cy="9.5" r="1.3" /><circle cx="12.5" cy="15.5" r="1.3" /><circle cx="7.8" cy="15" r="1" /><circle cx="16.5" cy="15" r="1" /></svg>
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
