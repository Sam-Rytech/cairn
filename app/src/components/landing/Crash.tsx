"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { clamp, drive, easeOutCubic, range, smoothstep } from "@/lib/scroll";
import { EXAMPLE, content } from "./content";

// Beats, as windows of the stage's scroll progress:
// 0.00–0.08  arrive: title and setup settle, the lines haven't started
// 0.08–0.86  the crash draws left to right; price, months and captions follow the pen
// 0.86–1.00  hold on the result; the verdict stays up until the stage unpins
const BEATS = { draw: [0.08, 0.86] as const };

const W = 1000, H = 520, X0 = 24, X1 = 976, TOP = 70, BOT = 470;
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
  const priceOut = useRef<HTMLSpanElement>(null);
  const changeOut = useRef<HTMLSpanElement>(null);
  const plainOut = useRef<HTMLSpanElement>(null);
  const heldOut = useRef<HTMLSpanElement>(null);
  const bars = useRef<HTMLSpanElement[]>([]);
  const [step, setStep] = useState(0);
  const [done, setDone] = useState(false);

  const pts = useMemo(() => Array.from({ length: N + 1 }, (_, i) => ({ t: i / N, v: solAt(i / N) })), []);
  const low = pts.map((p, i) => `${i ? "L" : "M"}${xOf(p.t).toFixed(1)} ${yOf(p.v).toFixed(1)}`).join(" ");
  const high = `M${X0} ${yOf(1)} L${X1} ${yOf(1)}`;
  const gap = `${low} L${X1} ${yOf(1)} L${X0} ${yOf(1)} Z`;
  const months = (v: number) => (EXAMPLE.sol * price * v) / EXAMPLE.spendPerMonth;
  const usd = (v: number) => `$${Math.round((EXAMPLE.sol * price * v) / 1000).toLocaleString("en-US")}k`;
  const startMonths = months(1);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    let current = -1;
    let ended = false;
    return drive(el, (p) => {
      const u = easeOutCubic(range(p, ...BEATS.draw)) * 0.15 + range(p, ...BEATS.draw) * 0.85;
      const v = solAt(u);
      const x = xOf(u);
      clip.current?.setAttribute("width", String(x - X0 + 2));
      riderLow.current?.setAttribute("transform", `translate(${x} ${yOf(v)})`);
      riderHigh.current?.setAttribute("transform", `translate(${x} ${yOf(1)})`);
      if (priceOut.current) priceOut.current.textContent = `$${(price * v).toFixed(2)}`;
      if (changeOut.current) changeOut.current.textContent = u < 0.002 ? "today" : `${((v - 1) * 100).toFixed(0)}%`;
      if (plainOut.current) plainOut.current.textContent = months(v).toFixed(1);
      if (heldOut.current) heldOut.current.textContent = startMonths.toFixed(1);
      const s = clamp(Math.floor(u * 3), 0, 2);
      bars.current.forEach((b, i) => b.style.setProperty("--fill", String(clamp(u * 3 - i))));
      if (s !== current) { current = s; setStep(s); }
      const isEnd = p >= BEATS.draw[1];
      if (isEnd !== ended) { ended = isEnd; setDone(isEnd); }
    });
    // months/startMonths derive from price; re-subscribe when it changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [price]);

  const c = content.crash;
  const s = c.steps[step]!;
  return (
    <section ref={stage} id="crash" className="crash" aria-labelledby="crash-title">
      <div className="crash-pin">
        <div className="crash-copy">
          <p className="eyebrow">{c.eyebrow}</p>
          <h2 id="crash-title" className="section-title">{c.title}</h2>
          <p className="crash-setup">{c.setup}</p>
          <div className="crash-step" aria-live="polite">
            <div className="crash-bars" aria-hidden>
              {c.steps.map((_, i) => <span key={i} ref={(n) => { if (n) bars.current[i] = n; }} />)}
            </div>
            <h3>{done ? `Plain SOL: ${(startMonths / 2).toFixed(1)} months. With Cairn: still ${startMonths.toFixed(1)}.` : s.title}</h3>
            <p>{s.body}</p>
          </div>
        </div>

        <figure className="crash-chart">
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Illustration: SOL falls by half over nine weeks. Plain SOL runway falls from ${startMonths.toFixed(1)} to ${(startMonths / 2).toFixed(1)} months; with Cairn it stays at ${startMonths.toFixed(1)}.`}>
            <defs>
              <clipPath id="crash-draw"><rect ref={clip} x={X0 - 1} y={0} width={2} height={H} /></clipPath>
              <pattern id="crash-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="8" height="8" fill="var(--indigo-100)" />
                <line x1="0" y1="0" x2="0" y2="8" stroke="var(--indigo-200)" strokeWidth="3" />
              </pattern>
            </defs>
            {[1, 0.75, 0.5].map((v) => (
              <g key={v} className="crash-grid">
                <line x1={X0} x2={X1} y1={yOf(v)} y2={yOf(v)} />
                <text x={X0} y={yOf(v) - 18}>{usd(v)}</text>
              </g>
            ))}
            {[0, 3, 6, 9].map((w) => (
              <text key={w} className="crash-axis" x={xOf(w / 9)} y={H - 18} textAnchor={w === 0 ? "start" : w === 9 ? "end" : "middle"}>{w === 0 ? "Today" : `Week ${w}`}</text>
            ))}
            <path className="crash-ghost" d={low} />
            <g clipPath="url(#crash-draw)">
              <path d={gap} fill="url(#crash-hatch)" />
              <path className="crash-line crash-line-plain" d={low} />
              <path className="crash-line crash-line-held" d={high} />
            </g>
            <text className="crash-gap-label" x={xOf(0.72)} y={yOf(0.84)} textAnchor="middle" style={{ opacity: done ? 1 : 0 }}>{c.gapLabel}</text>
            <g ref={riderHigh} transform={`translate(${X0} ${yOf(1)})`} aria-hidden>
              <circle r="13" className="rider-halo" /><circle r="5.5" className="rider-held" />
            </g>
            <g ref={riderLow} transform={`translate(${X0} ${yOf(1)})`} aria-hidden>
              <circle r="5.5" className="rider-plain" />
            </g>
          </svg>
        </figure>

        <dl className="crash-readouts">
          <div><dt>SOL</dt><dd><span ref={priceOut}>${price.toFixed(2)}</span> <span ref={changeOut} className="crash-change">today</span></dd></div>
          <div><dt><i className="key-plain" aria-hidden />{c.unprotected}</dt><dd><span ref={plainOut}>{startMonths.toFixed(1)}</span> <span className="unit">months</span></dd></div>
          <div><dt><i className="key-held" aria-hidden />{c.protected}</dt><dd className="held"><span ref={heldOut}>{startMonths.toFixed(1)}</span> <span className="unit">months</span></dd></div>
        </dl>
        <p className="crash-foot">{c.footnote}</p>
      </div>
    </section>
  );
}
