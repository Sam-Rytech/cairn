"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { drive, easeOutCubic, range, smoothstep } from "@/lib/scroll";
import { EXAMPLE, content } from "./content";

// Beats, as windows of the stage's scroll progress. The chart panel stays put on the left
// (like an instrument); the right column steps through the story.
// 0.00–0.22  step 01: the treasury, chart at "today"
// 0.22–0.50  step 02: SOL falls, the plain line draws down
// 0.50–0.76  step 03: the hedge, the protected line and the kept gap fill in
// 0.76–1.00  step 04: the result holds
const STEP_AT = [0, 0.22, 0.5, 0.76] as const;
const DRAW = [0.2, 0.78] as const;

const W = 1000, H = 560, X0 = 24, X1 = 976, TOP = 70, BOT = 500;
const N = 72;
/** SOL as a share of today's price, week 0 → week 9. Starts at 1, ends at exactly 0.5. */
const solAt = (t: number) => {
  const env = Math.sin(t * Math.PI);
  return 1 - 0.5 * smoothstep(t) + env * (0.032 * Math.sin(t * 23) + 0.02 * Math.sin(t * 7.3 + 1));
};
const xOf = (t: number) => X0 + t * (X1 - X0);
const yOf = (v: number) => TOP + ((1 - v) / 0.6) * (BOT - TOP);

export function Crash({ price }: { price: number }) {
  const stage = useRef<HTMLElement>(null);
  const clip = useRef<SVGRectElement>(null);
  const riderLow = useRef<SVGGElement>(null);
  const riderHigh = useRef<SVGGElement>(null);
  const priceOut = useRef<HTMLElement>(null);
  const plainOut = useRef<HTMLElement>(null);
  const heldOut = useRef<HTMLElement>(null);
  const progress = useRef<HTMLSpanElement>(null);
  const [step, setStep] = useState(0);

  const pts = useMemo(() => Array.from({ length: N + 1 }, (_, i) => ({ t: i / N, v: solAt(i / N) })), []);
  const low = pts.map((p, i) => `${i ? "L" : "M"}${xOf(p.t).toFixed(1)} ${yOf(p.v).toFixed(1)}`).join(" ");
  const high = `M${X0} ${yOf(1)} L${X1} ${yOf(1)}`;
  const gap = `${low} L${X1} ${yOf(1)} L${X0} ${yOf(1)} Z`;
  const months = (v: number) => (EXAMPLE.sol * price * v) / EXAMPLE.spendPerMonth;
  const usd = (v: number) => `$${Math.round((EXAMPLE.sol * price * v) / 1000).toLocaleString("en-US")}k`;
  const start = months(1);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    let current = -1;
    return drive(el, (p) => {
      const u = easeOutCubic(range(p, ...DRAW)) * 0.2 + range(p, ...DRAW) * 0.8;
      const v = solAt(u);
      const x = xOf(u);
      clip.current?.setAttribute("width", String(x - X0 + 2));
      riderLow.current?.setAttribute("transform", `translate(${x} ${yOf(v)})`);
      riderHigh.current?.setAttribute("transform", `translate(${x} ${yOf(1)})`);
      if (priceOut.current) priceOut.current.textContent = `$${(price * v).toFixed(2)}`;
      if (plainOut.current) plainOut.current.textContent = `${months(v).toFixed(1)} mo`;
      if (heldOut.current) heldOut.current.textContent = `${start.toFixed(1)} mo`;
      if (progress.current) progress.current.style.transform = `scaleY(${p})`;
      let s = 0;
      STEP_AT.forEach((at, i) => { if (p >= at) s = i; });
      if (s !== current) { current = s; setStep(s); }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [price]);

  const c = content.crash;
  const fill = (t: string) => t.replace(/\{months\}/g, start.toFixed(1)).replace(/\{half\}/g, (start / 2).toFixed(1));
  return (
    <section ref={stage} id="crash" className="crash" aria-labelledby="crash-title">
      <div className="crash-pin">
        <dl className="ticker" aria-label="Readout">
          <div><dt>SOL</dt><dd ref={priceOut as React.RefObject<HTMLElement>}>${price.toFixed(2)}</dd></div>
          <div><dt>{c.unprotected}</dt><dd ref={plainOut as React.RefObject<HTMLElement>}>{start.toFixed(1)} mo</dd></div>
          <div><dt>{c.protected}</dt><dd ref={heldOut as React.RefObject<HTMLElement>} className="held">{start.toFixed(1)} mo</dd></div>
        </dl>

        <figure className="instrument">
          <figcaption className="instrument-cap"><span>{c.eyebrow}</span><span className="instrument-key"><i className="key-plain" aria-hidden />{c.unprotected}<i className="key-held" aria-hidden />{c.protected}</span></figcaption>
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Illustration: SOL falls by half over nine weeks. Plain SOL runway falls from ${start.toFixed(1)} to ${(start / 2).toFixed(1)} months; with Cairn it stays at ${start.toFixed(1)}.`}>
            <defs>
              <clipPath id="crash-draw"><rect ref={clip} x={X0 - 1} y={0} width={2} height={H} /></clipPath>
              <pattern id="crash-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(165,187,255,0.28)" strokeWidth="2.5" />
              </pattern>
            </defs>
            {[1, 0.75, 0.5].map((v) => (
              <g key={v} className="crash-grid">
                <line x1={X0} x2={X1} y1={yOf(v)} y2={yOf(v)} />
                <text x={X0} y={yOf(v) - 16}>{usd(v)}</text>
              </g>
            ))}
            {[0, 3, 6, 9].map((w) => (
              <text key={w} className="crash-axis" x={xOf(w / 9)} y={H - 14} textAnchor={w === 0 ? "start" : w === 9 ? "end" : "middle"}>{w === 0 ? "Today" : `Week ${w}`}</text>
            ))}
            <path className="crash-ghost" d={low} />
            <g clipPath="url(#crash-draw)">
              <path d={gap} fill="url(#crash-hatch)" className={step >= 2 ? "gap on" : "gap"} />
              <path className="crash-line crash-line-plain" d={low} />
              <path className="crash-line crash-line-held" d={high} />
            </g>
            <text className="crash-gap-label" x={xOf(0.72)} y={yOf(0.84)} textAnchor="middle" style={{ opacity: step >= 3 ? 1 : 0 }}>{c.gapLabel}</text>
            <g ref={riderHigh} transform={`translate(${X0} ${yOf(1)})`} aria-hidden><circle r="14" className="rider-halo" /><circle r="6" className="rider-held" /></g>
            <g ref={riderLow} transform={`translate(${X0} ${yOf(1)})`} aria-hidden><circle r="6" className="rider-plain" /></g>
          </svg>
          <p className="crash-foot">{c.footnote}</p>
        </figure>

        <div className="steps-col">
          <span className="steps-rail" aria-hidden><span ref={progress} /></span>
          {c.steps.map((s, i) => (
            <article key={s.tag} className={`story-step${i === step ? " on" : ""}`} aria-hidden={i !== step}>
              <p className="tag">{s.tag}</p>
              {i === 0 ? <h2 id="crash-title" className="story-title">{s.title}</h2> : <h3 className="story-title">{s.title}</h3>}
              <p className="story-body">{fill(s.body)}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
