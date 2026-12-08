"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { fmtSol, fmtUsd, whatIf, type PricePoint } from "@/lib/model";

const H = 260, L = 48, T = 16, B = 28;

/** Last 7 days: the same SOL, protected vs not. Two series, one axis. */
export function WhatIfChart({ history, sol }: { history: PricePoint[]; sol: number }) {
  const data = useMemo(() => whatIf(history, sol), [history, sol]);
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    // Draw in real pixels so axis text stays readable on small screens.
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(300, Math.round(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [data.length > 1]);
  const narrow = W < 480;
  const R = narrow ? 52 : 108;

  if (data.length < 2) return <p className="muted">Price history from Phoenix isn&apos;t available right now. Refresh in a minute.</p>;

  const t0 = data[0]!.t, t1 = data.at(-1)!.t;
  const vals = data.flatMap((d) => [d.protectedUsd, d.unprotectedUsd]);
  const pad = (Math.max(...vals) - Math.min(...vals)) * 0.12 || 1;
  const lo = Math.min(...vals) - pad, hi = Math.max(...vals) + pad;
  const sx = (t: number) => L + ((t - t0) / (t1 - t0)) * (W - L - R);
  const sy = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const path = (k: "protectedUsd" | "unprotectedUsd") => data.map((d, i) => `${i ? "L" : "M"}${sx(d.t).toFixed(1)},${sy(d[k]).toFixed(1)}`).join("");
  const grid = [0, 0.5, 1].map((f) => lo + pad + f * (hi - lo - 2 * pad));
  const days = Array.from({ length: 8 }, (_, i) => t0 + i * 86_400_000).filter((t) => t <= t1);
  const last = data.at(-1)!;
  const h = hover == null ? null : data[hover]!;

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = svgRef.current!.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const t = t0 + ((px - L) / (W - L - R)) * (t1 - t0);
    let best = 0;
    for (let i = 1; i < data.length; i++) if (Math.abs(data[i]!.t - t) < Math.abs(data[best]!.t - t)) best = i;
    setHover(best);
  };
  const fmtK = (v: number) => (Math.abs(v) >= 1000 ? `$${(v / 1000).toFixed(v >= 10_000 ? 0 : 1)}k` : `$${v.toFixed(0)}`);
  const labelGap = Math.abs(sy(last.protectedUsd) - sy(last.unprotectedUsd)) < 16 ? 8 : 0;

  return (
    <figure className="chart">
      <figcaption>
        <span className="chart-title">{fmtSol(sol)} over the last 7 days</span>
        <span className="legend">
          <span className="key key-protected">Protected</span>
          <span className="key key-unprotected">Unprotected</span>
        </span>
      </figcaption>
      <div className="chart-plot" ref={boxRef}>
        <svg
          ref={svgRef} viewBox={`0 0 ${W} ${H}`} role="img"
          aria-label={`Protected value moved from ${fmtUsd(data[0]!.protectedUsd)} to ${fmtUsd(last.protectedUsd)}; unprotected from ${fmtUsd(data[0]!.unprotectedUsd)} to ${fmtUsd(last.unprotectedUsd)}`}
          onPointerMove={onMove} onPointerLeave={() => setHover(null)}
        >
          {grid.map((g) => (
            <g key={g}>
              <line className="grid" x1={L} x2={W - R} y1={sy(g)} y2={sy(g)} />
              <text className="axis" x={L - 8} y={sy(g) + 4} textAnchor="end">{fmtK(g)}</text>
            </g>
          ))}
          {days.map((t) => (
            <text key={t} className="axis" x={sx(t)} y={H - 8} textAnchor="middle">
              {new Date(t).toLocaleDateString("en-US", { weekday: "short" })}
            </text>
          ))}
          <path className="line line-unprotected" d={path("unprotectedUsd")} />
          <path className="line line-protected" d={path("protectedUsd")} />
          <text className="direct" x={W - R + 8} y={sy(last.protectedUsd) + 4 - labelGap}>{narrow ? "" : "Protected "}{fmtK(last.protectedUsd)}</text>
          <text className="direct" x={W - R + 8} y={sy(last.unprotectedUsd) + 4 + labelGap}>{narrow ? "" : "Unprotected "}{fmtK(last.unprotectedUsd)}</text>
          {h && (
            <g>
              <line className="crosshair" x1={sx(h.t)} x2={sx(h.t)} y1={T} y2={H - B} />
              <circle className="dot dot-protected" cx={sx(h.t)} cy={sy(h.protectedUsd)} r={4.5} />
              <circle className="dot dot-unprotected" cx={sx(h.t)} cy={sy(h.unprotectedUsd)} r={4.5} />
            </g>
          )}
        </svg>
        {h && (
          <div className="tooltip" style={{ left: `${(sx(h.t) / W) * 100}%` }} role="status">
            <div className="tooltip-time">{new Date(h.t).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" })}</div>
            <div>SOL {fmtUsd(h.price)}</div>
            <div><i className="swatch swatch-protected" />Protected {fmtUsd(h.protectedUsd)}</div>
            <div><i className="swatch swatch-unprotected" />Unprotected {fmtUsd(h.unprotectedUsd)}</div>
          </div>
        )}
      </div>
      <details className="table-view more">
        <summary>Show as a table</summary>
        <table>
          <thead><tr><th>Day</th><th>SOL price</th><th>Protected</th><th>Unprotected</th></tr></thead>
          <tbody>
            {data.filter((_, i) => i % 24 === 0 || i === data.length - 1).map((d) => (
              <tr key={d.t}>
                <td>{new Date(d.t).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}</td>
                <td>{fmtUsd(d.price)}</td><td>{fmtUsd(d.protectedUsd)}</td><td>{fmtUsd(d.unprotectedUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
