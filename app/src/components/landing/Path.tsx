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
  const rider = useRef<SVGCircleElement>(null);
  const plug = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current, s = svg.current, ln = line.current, gh = ghost.current;
    if (!el || !s || !ln || !gh) return;
    let total = 1;
    // Route the line from the top centre, past each card's inner edge, down to the plug.
    const route = () => {
      // offset* values ignore the cards' reveal transforms, so the route matches where they settle.
      const w = el.offsetWidth, h = el.offsetHeight;
      s.setAttribute("viewBox", `0 0 ${w} ${h}`);
      const narrow = w < 760;
      const pts: [number, number][] = [[narrow ? 22 : w / 2, 0]];
      el.querySelectorAll<HTMLElement>(".path-card").forEach((c, i) => {
        const y = c.offsetTop + Math.min(c.offsetHeight / 2, 140);
        if (narrow) pts.push([22, y]);
        else pts.push([i % 2 === 0 ? c.offsetLeft + c.offsetWidth : c.offsetLeft, y]);
      });
      const pl = plug.current;
      pts.push([narrow ? 22 : w / 2, pl ? pl.offsetTop + pl.offsetHeight / 2 : h]);
      let d = `M${pts[0]![0]} ${pts[0]![1]}`;
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1]!, [x1, y1] = pts[i]!;
        const k = (y1 - y0) * 0.55;
        d += ` C${x0} ${y0 + k} ${x1} ${y1 - k} ${x1} ${y1}`;
      }
      ln.setAttribute("d", d);
      gh.setAttribute("d", d);
      total = ln.getTotalLength();
      ln.style.strokeDasharray = `${total} ${total}`;
    };
    route();
    const ro = new ResizeObserver(route);
    ro.observe(el);
    void document.fonts?.ready.then(route);
    let last = -1;
    const off = onFrame(() => {
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight;
      if (r.bottom < 0 || r.top > vh) return;
      // The pen sits at 62% down the viewport, so the line arrives at each card as it comes into view.
      const p = clamp((vh * 0.62 - r.top) / r.height);
      if (Math.abs(p - last) < 0.0002) return;
      last = p;
      ln.style.strokeDashoffset = String(total * (1 - p));
      const pt = ln.getPointAtLength(total * p);
      rider.current?.setAttribute("cx", String(pt.x));
      rider.current?.setAttribute("cy", String(pt.y));
      plug.current?.classList.toggle("lit", p > 0.985);
    });
    return () => { off(); ro.disconnect(); };
  }, []);

  return (
    <section id="how" className="path" aria-labelledby="how-title">
      <h2 id="how-title" className="sr-only">How Cairn works</h2>
      <div ref={root} className="path-inner">
        <svg ref={svg} className="path-svg" aria-hidden preserveAspectRatio="none">
          <path ref={ghost} className="path-ghost" />
          <path ref={line} className="path-line" />
          <circle ref={rider} r="7" className="path-rider" />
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
