"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { clamp, onFrame } from "@/lib/scroll";
import { CairnMark } from "../CairnMark";
import { content } from "./content";

type Card = (typeof content.path.cards)[number] & {
  body?: string; stats?: string[][]; note?: string; can?: string[]; cannot?: string[];
  links?: { label: string; href: string }[]; refused?: string; cta?: { label: string; href: string };
};

/**
 * Numbered cards alternating left and right, joined by one line that winds between them and
 * draws itself as you scroll. The line ends at a stone (the Cairn mark) above the closing call.
 */
export function Path({ children }: { children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const line = useRef<SVGPathElement>(null);
  const ghost = useRef<SVGPathElement>(null);
  const head = useRef<SVGGElement>(null);
  const hot = useRef<SVGPathElement>(null);
  const glow = useRef<SVGPathElement>(null);
  const plug = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current, s = svg.current, ln = line.current, gh = ghost.current;
    if (!el || !s || !ln || !gh) return;
    let total = 1;
    // Points along the line every few pixels, so each frame is a lookup, not a path measurement.
    let lut = new Float32Array(0);
    const LUT_STEP = 4;
    const HOT = 220, GLOW = 140; // lengths of the lit stretch behind the head
    // Route the line from the top centre through each card's middle, so it runs behind the cards
    // and only shows in the gaps between them, down to the plug.
    const route = () => {
      // offset* values ignore the cards' reveal transforms, so the route matches where they settle.
      const w = el.offsetWidth, h = el.offsetHeight;
      s.setAttribute("viewBox", `0 0 ${w} ${h}`);
      const pts: [number, number][] = [[w / 2, 0]];
      el.querySelectorAll<HTMLElement>(".path-card").forEach((c) => {
        pts.push([c.offsetLeft + c.offsetWidth / 2, c.offsetTop + c.offsetHeight / 2]);
      });
      const pl = plug.current;
      pts.push([w / 2, pl ? pl.offsetTop + pl.offsetHeight / 2 : h]);
      let d = `M${pts[0]![0]} ${pts[0]![1]}`;
      // Sample each curve directly (a few hundred points in all) and measure as we go; asking the
      // browser for points along the path re-walks it on every call and froze the page for seconds.
      const SUB = 96;
      const poly: number[] = [pts[0]![0], pts[0]![1]], cum: number[] = [0];
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1]!, [x1, y1] = pts[i]!;
        const k = (y1 - y0) * 0.55;
        d += ` C${x0} ${y0 + k} ${x1} ${y1 - k} ${x1} ${y1}`;
        // Control points: (x0, y0+k) and (x1, y1-k).
        for (let j = 1; j <= SUB; j++) {
          const t = j / SUB, u = 1 - t;
          const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, e = t * t * t;
          const x = a * x0 + b * x0 + c * x1 + e * x1;
          const y = a * y0 + b * (y0 + k) + c * (y1 - k) + e * y1;
          const px = poly[poly.length - 2]!, py = poly[poly.length - 1]!;
          cum.push(cum[cum.length - 1]! + Math.hypot(x - px, y - py));
          poly.push(x, y);
        }
      }
      for (const p of [ln, gh, hot.current, glow.current]) p?.setAttribute("d", d);
      total = Math.max(1, cum[cum.length - 1]!);
      // Resample at an even LUT_STEP spacing along the length, for a constant-time lookup per frame.
      const n = Math.ceil(total / LUT_STEP) + 1;
      lut = new Float32Array(n * 2);
      for (let i = 0, j = 1; i < n; i++) {
        const at = Math.min(total, i * LUT_STEP);
        while (j < cum.length - 1 && cum[j]! < at) j++;
        const seg = cum[j]! - cum[j - 1]!, f = seg > 0 ? (at - cum[j - 1]!) / seg : 0;
        lut[i * 2] = poly[(j - 1) * 2]! + (poly[j * 2]! - poly[(j - 1) * 2]!) * f;
        lut[i * 2 + 1] = poly[(j - 1) * 2 + 1]! + (poly[j * 2 + 1]! - poly[(j - 1) * 2 + 1]!) * f;
      }
      ln.style.strokeDasharray = `${total} ${total}`;
      hot.current?.style.setProperty("stroke-dasharray", `${HOT} ${total + HOT}`);
      glow.current?.style.setProperty("stroke-dasharray", `${GLOW} ${total + GLOW}`);
      last = -1;
    };
    let last = -1;
    route();
    const ro = new ResizeObserver(route);
    ro.observe(el);
    void document.fonts?.ready.then(route);
    let shown = true;
    const off = onFrame(() => {
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight;
      const visible = r.bottom > 0 && r.top < vh;
      if (visible !== shown) { shown = visible; s.classList.toggle("idle", !visible); }
      if (!visible) return;
      // The pen sits at 62% down the viewport, so the line arrives at each card as it comes into view.
      const p = clamp((vh * 0.62 - r.top) / r.height);
      if (Math.abs(p - last) < 0.0002) return;
      last = p;
      const at = total * p;
      ln.style.strokeDashoffset = String(total - at);
      hot.current?.style.setProperty("stroke-dashoffset", String(HOT - at));
      glow.current?.style.setProperty("stroke-dashoffset", String(GLOW - at));
      if (lut.length < 4) return;
      const f = at / LUT_STEP, i = Math.min(Math.floor(f), lut.length / 2 - 2), k = Math.min(1, f - i);
      const x = lut[i * 2]! + (lut[i * 2 + 2]! - lut[i * 2]!) * k, y = lut[i * 2 + 1]! + (lut[i * 2 + 3]! - lut[i * 2 + 1]!) * k;
      head.current?.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
      plug.current?.classList.toggle("lit", p > 0.985);
    });
    return () => { off(); ro.disconnect(); };
  }, []);

  return (
    <section id="how" className="path" aria-labelledby="how-title">
      <h2 id="how-title" className="sr-only">How Cairn works</h2>
      <div ref={root} className="path-inner">
        <svg ref={svg} className="path-svg" aria-hidden preserveAspectRatio="none">
          <defs>
            <radialGradient id="path-halo">
              <stop offset="0" stopColor="#3a4fd1" stopOpacity="0.45" />
              <stop offset="0.45" stopColor="#7e9aff" stopOpacity="0.18" />
              <stop offset="1" stopColor="#7e9aff" stopOpacity="0" />
            </radialGradient>
          </defs>
          <path ref={ghost} className="path-ghost" />
          <path ref={line} className="path-line" />
          <path ref={glow} className="path-glow" />
          <path ref={hot} className="path-hot" />
          <g ref={head} className="path-head">
            <circle r="26" fill="url(#path-halo)" />
            <circle r="10" className="path-ring" />
            <circle r="5.5" className="path-core" />
          </g>
        </svg>
        {(content.path.cards as Card[]).map((c, i) => (
          <article key={c.n} id={c.tag === "Safety" ? "safety" : undefined} className={`path-card card ${i % 2 ? "right" : "left"}`} data-reveal>
            <p className="path-n">{c.n}</p>
            <p className="tag">{c.tag}</p>
            <h3 className="path-title">{c.title}</h3>
            {c.body && <p className="path-body">{c.body}</p>}
            {c.stats && (
              <dl className="path-stats">
                {c.stats.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
              </dl>
            )}
            {c.can && c.cannot && (
              <div className="path-cols">
                <div><p className="tag">Can</p><ul className="ticks">{c.can.map((t) => <li key={t}>{t}</li>)}</ul></div>
                <div><p className="tag">Can&apos;t</p><ul className="crosses">{c.cannot.map((t) => <li key={t}>{t}</li>)}</ul></div>
              </div>
            )}
            {c.links && (
              <ul className="path-links">
                {c.links.map((l) => <li key={l.href}><a href={l.href} target="_blank" rel="noreferrer">{l.label} <span aria-hidden>↗</span></a></li>)}
              </ul>
            )}
            {c.refused && <p className="path-refused">{c.refused}</p>}
            {c.note && <p className="path-note">{c.note}</p>}
            {c.cta && <Link href={c.cta.href} className="arrow-pill">{c.cta.label}<span className="arrow-dot" aria-hidden>→</span></Link>}
          </article>
        ))}
        <div ref={plug} className="plug" aria-hidden><CairnMark className="plug-mark" /></div>
        {children}
      </div>
    </section>
  );
}
