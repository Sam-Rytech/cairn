"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { easeOutCubic, onFrame, pinProgress, range, scrollToTarget, smoothstep } from "@/lib/scroll";
import { CairnMark } from "../CairnMark";
import { content } from "./content";
import type { GlassScene } from "./glassScene";

// Beats, as windows of the hero stage's scroll progress:
// 0.00–0.04  the glass hero as it loads, drag to turn the cube
// 0.03–0.20  the overlay (nav, tagline, button) fades away
// 0.04–0.16  the picture turns into dots (ordered dither)
// 0.16–0.84  the dots burst outward from the cube's centre
// 0.80–1.00  the ground turns to the next section's colour, so the stage hands off with no seam
const BEATS = { ui: [0.03, 0.2], appear: [0.04, 0.16], burst: [0.16, 0.84], handoff: [0.8, 1] } as const;

/** onLoad reports how far the hero has loaded, 0–1; 1 means the model, fonts and first frame are in. */
export function GlassHero({ onLoad }: { onLoad?: (f: number) => void }) {
  const stage = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const ui = useRef<HTMLDivElement>(null);
  const [webgl, setWebgl] = useState(true);
  const h = content.hero;

  useEffect(() => {
    const el = stage.current, cv = canvas.current;
    if (!el || !cv) return;
    const family = getComputedStyle(document.documentElement).getPropertyValue("--font-serif").trim() || "Newsreader, serif";
    let fonts = false, model = false, sent = 0, disposed = false;
    let cleanup = () => {};
    const report = (f: number) => { if (f > sent) { sent = f; onLoad?.(f); } };
    const noWebgl = () => { setWebgl(false); onLoad?.(1); };
    // three.js (about 600 KB) loads on demand, so other pages and the first paint never wait for it.
    import("./glassScene").then(({ createGlassScene }) => {
      if (disposed) return;
      let scene: GlassScene;
      try {
        scene = createGlassScene(cv, {
          lines: h.lines, fontFamily: family, fontWeight: 400,
          reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
          onModel: () => { model = true; },
          onProgress: (f) => report(f * 0.9),
        });
      } catch {
        noWebgl();
        return;
      }
      void scene.ready.then(() => { fonts = true; });
      scene.layout();
      const ro = new ResizeObserver(() => scene.layout());
      ro.observe(cv);
      let last = performance.now(), lastO = -1;
      const off = onFrame((time) => {
        const dt = (time - last) / 1000;
        last = time;
        const { p, rect, vh } = pinProgress(el);
        if (rect.bottom < 0 || rect.top > vh) return;
        const o = 1 - range(p, ...BEATS.ui);
        if (ui.current && o !== lastO) {
          lastO = o;
          ui.current.style.opacity = String(o);
          ui.current.style.visibility = o < 0.01 ? "hidden" : "visible";
        }
        scene.frame(dt, {
          appear: smoothstep(range(p, ...BEATS.appear)),
          burst: easeOutCubic(range(p, ...BEATS.burst)) * 0.35 + range(p, ...BEATS.burst) * 0.65,
          handoff: smoothstep(range(p, ...BEATS.handoff)),
        });
        // Model and headline in place: compile every shader behind the intro, then call it ready.
        if (sent < 1 && model && fonts && scene.warm()) report(1);
      });
      cleanup = () => { off(); ro.disconnect(); scene.destroy(); };
    }, noWebgl);
    return () => { disposed = true; cleanup(); };
  }, [h.lines, onLoad]);

  const jump = (sel: string) => (e: React.MouseEvent) => { e.preventDefault(); scrollToTarget(sel); };

  return (
    <section ref={stage} id="hero" className={`glass-stage${webgl ? "" : " no-webgl"}`} aria-labelledby="hero-title">
      <div className="glass-hero">
        <canvas ref={canvas} id="scene" aria-label="A rotatable glass cube beside the words “Your runway, held.” Drag sideways to rotate." />
        <div ref={ui} className="glass-ui">
          <h1 id="hero-title" className={webgl ? "sr-only" : "glass-fallback"}>{h.lines.join(" ")}</h1>
          <header className="glass-nav">
            <Link href="/" className="glass-logo"><CairnMark className="glass-logo-mark" /><b>Cairn</b></Link>
            <ul className="glass-links">
              <li><a href="#how" onClick={jump("#how")}>{content.nav.how}</a></li>
              <li><a href="#safety" onClick={jump("#safety")}>{content.nav.safetyShort}</a></li>
              <li><Link href="/app">{content.nav.open}</Link></li>
            </ul>
          </header>
          <p className="glass-tagline">{h.taglineA}<br />{h.taglineB} <strong>{h.taglineStrong}</strong></p>
          <Link href="/app" className="glass-cta">{h.primary} <span aria-hidden>→</span></Link>
        </div>
      </div>
    </section>
  );
}
