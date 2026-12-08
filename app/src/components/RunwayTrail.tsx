"use client";
import { useMemo } from "react";
import { addMonths, canChooseShare, fmtMonths, fmtUsd, monthYear, runwayAt, type ViewModel } from "@/lib/model";

/** The page's one bold element: runway drawn as a trail of months, marked by a cairn. */
export function RunwayTrail({ vm, price, onPrice, share, onShare }: {
  vm: ViewModel; price: number; onPrice: (p: number) => void; share: number; onShare: (s: number) => void;
}) {
  const now = useMemo(() => new Date(), []);
  const choose = canChooseShare(vm);
  const pick = choose ? share : undefined;
  const pct = Math.round((choose ? share : vm.protectedShare) * 100);
  const r = runwayAt(vm, price, pick);
  const prot = r.hedgedMonths;
  const unprot = r.unhedgedMonths;
  const finite = [prot, unprot].filter(Number.isFinite);
  const span = Math.max(12, Math.ceil(Math.max(0, ...finite) + 3));
  const x = (m: number) => `${(Math.min(Math.max(m, 0), span) / span) * 100}%`;
  const gap = prot - unprot;
  const min = Math.max(1, Math.round(vm.mark * 0.3));
  const max = Math.round(vm.mark * 2.5);
  const changePct = (price / vm.mark - 1) * 100;
  const when = (m: number) =>
    !Number.isFinite(m) ? "no end date at this spend" : m < 1 ? `${monthYear(addMonths(now, m))}, under a month away` : monthYear(addMonths(now, m));
  const edge = (m: number) => (m / span < 0.25 ? " at-start" : m / span > 0.75 ? " at-end" : "");

  const ticks = Array.from({ length: span + 1 }, (_, i) => {
    const d = addMonths(now, i);
    return { i, d, january: d.getMonth() === 0 && i >= 2 }; // no year label right beside "Now"
  });

  return (
    <section className="trail" aria-labelledby="trail-title">
      <h1 id="trail-title" className="trail-title">
        {vm.mode === "unprotected"
          ? <>Your runway reaches {when(runwayAt(vm, vm.mark, pick).unhedgedMonths)}.</>
          : <>Protected, your runway reaches {when(prot)}.</>}
      </h1>
      <p className="trail-sub">
        {vm.mode === "unprotected" ? (
          Math.abs(gap) < 0.05
            ? <>Nothing is protected yet. Move the price below to see what a fall in SOL would do, and what protection would keep.</>
            : gap > 0
              ? <>If SOL fell to {fmtUsd(price)}, it would end in {when(unprot)}, {gap.toFixed(1)} months sooner. Protected today, it would stay at {when(prot)}.</>
              : <>If SOL rose to {fmtUsd(price)}, it would run {(-gap).toFixed(1)} months longer unprotected. {pct >= 100 ? "Protection gives up that upside to keep the date fixed." : `Protecting ${pct}% keeps the rest of that upside.`}</>
        ) : Math.abs(gap) < 0.05
          ? <>At {fmtUsd(price)} a SOL, protected and unprotected runway are the same: {fmtMonths(prot)}.</>
          : gap > 0
            ? <>Unprotected at {fmtUsd(price)} a SOL, it would end in {when(unprot)}, {gap.toFixed(1)} months sooner.</>
            : <>Unprotected at {fmtUsd(price)} a SOL, it would run {(-gap).toFixed(1)} months longer. {pct >= 100 ? "Protection gives up that upside to keep the date fixed." : `Protecting ${pct}% keeps the rest of that upside.`}</>}
      </p>

      <div className="ruler" role="img" aria-label={`Protected runway ${fmtMonths(prot)}; unprotected ${fmtMonths(unprot)}`}>
        <div className="ruler-track">
          <div className="ruler-protected" style={{ width: x(prot) }} />
          <div className="ruler-unprotected" style={{ width: x(unprot) }} />
        </div>
        <ol className="ruler-ticks" aria-hidden>
          {ticks.map((t) => (
            <li key={t.i} style={{ left: x(t.i) }} className={t.january ? "tick tick-year" : "tick"}>
              {t.i === 0 ? "Now" : t.january ? t.d.getFullYear() : t.d.toLocaleDateString("en-US", { month: "narrow" })}
            </li>
          ))}
        </ol>
        <div className={`marker marker-protected${edge(prot)}`} style={{ left: x(prot) }}>
          <svg className="cairn" viewBox="0 0 28 30" aria-hidden>
            <ellipse cx="14" cy="25" rx="12" ry="4.5" />
            <ellipse cx="14" cy="16.5" rx="8.5" ry="4" />
            <ellipse cx="14" cy="9" rx="5.5" ry="3.3" />
            <ellipse cx="14.5" cy="3.4" rx="3" ry="2.4" />
          </svg>
          <span className="marker-label">{vm.mode === "unprotected" ? "If protected" : "Protected"}{pct < 100 ? ` ${pct}%` : ""} <strong>{fmtMonths(prot)}</strong></span>
        </div>
        <div className={`marker marker-unprotected${edge(unprot)}`} style={{ left: x(unprot) }}>
          <span className="marker-label">Unprotected <strong>{fmtMonths(unprot)}</strong></span>
        </div>
      </div>

      <div className="stress">
        <label htmlFor="sol-price">If SOL trades at</label>
        <output htmlFor="sol-price" className="stress-value">
          {fmtUsd(price)}{" "}
          {Math.abs(changePct) < 0.5
            ? <span className="same">today&apos;s price</span>
            : <span className={changePct < 0 ? "down" : "up"}>{changePct > 0 ? "+" : ""}{changePct.toFixed(0)}% from today</span>}
        </output>
        <input
          id="sol-price" type="range" min={min} max={max} step={0.5} value={price}
          onChange={(e) => onPrice(Number(e.target.value))}
        />
        <button type="button" className="link" onClick={() => onPrice(vm.mark)} disabled={Math.abs(price - vm.mark) < 0.01}>
          Reset to today&apos;s price
        </button>
        <div className="presets" role="group" aria-label="Try a scenario">
          {[["SOL halves", 0.5], ["Today", 1], ["SOL doubles", 2]].map(([label, k]) => (
            <button key={label as string} type="button" className={Math.abs(price - vm.mark * (k as number)) < 0.01 ? "on" : ""}
              onClick={() => onPrice(Math.max(min, Math.min(max, vm.mark * (k as number))))}>{label}</button>
          ))}
        </div>
      </div>

      {choose && (
        <div className="share">
          <label htmlFor="share">Protect</label>
          <output htmlFor="share" className="share-value">{pct}% of the SOL <span>({solAmount(vm.totalSol * share)} of {solAmount(vm.totalSol)} SOL)</span></output>
          <input id="share" type="range" min={0} max={1} step={0.05} value={share} onChange={(e) => onShare(Number(e.target.value))} />
          <p className="share-note">The rest stays plain SOL: it falls in a crash and rises in a pump.</p>
        </div>
      )}

      <details className="more">
        <summary>Treasury value if SOL halves or doubles</summary>
        <Outcomes vm={vm} share={choose ? share : vm.protectedShare} choose={choose} />
      </details>
    </section>
  );
}

/** Treasury value in a crash, today and a pump: nothing, the chosen share, and all of it protected. */
function Outcomes({ vm, share, choose }: { vm: ViewModel; share: number; choose: boolean }) {
  const cases = [["SOL halves", 0.5], ["Today", 1], ["SOL doubles", 2]] as const;
  const rows: { label: string; share: number | undefined; mine?: boolean }[] = choose
    ? [
        { label: "Nothing protected", share: 0 },
        ...(share > 0.001 && share < 0.999 ? [{ label: `${Math.round(share * 100)}% protected`, share, mine: true }] : []),
        { label: "All protected", share: 1 },
      ].map((r) => ({ ...r, mine: r.mine ?? Math.abs((r.share ?? 0) - share) < 0.001 }))
    : [{ label: "Nothing protected", share: undefined }, { label: `Your position (${Math.round(share * 100)}% protected)`, share: undefined, mine: true }];
  const value = (row: (typeof rows)[number], i: number, k: number) => {
    const r = runwayAt(vm, vm.mark * k, row.share);
    return !choose && i === 0 ? r.unhedgedUsd : choose && row.share === 0 ? r.unhedgedUsd : r.hedgedUsd;
  };
  const today = (row: (typeof rows)[number], i: number) => value(row, i, 1);
  return (
    <table className="outcomes">
      <thead><tr><th scope="col"></th>{cases.map(([l]) => <th key={l} scope="col">{l}</th>)}</tr></thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={row.label} className={row.mine ? "mine" : ""}>
            <th scope="row">{row.label}</th>
            {cases.map(([l, k]) => {
              const v = value(row, i, k);
              const d = v / today(row, i) - 1;
              return <td key={l}>{fmtUsd(v)}{k !== 1 && <span className={d < -0.005 ? "down" : d > 0.005 ? "up" : "same"}>{d > 0 ? "+" : ""}{(d * 100).toFixed(0)}%</span>}</td>;
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Whole SOL for big treasuries; small ones keep enough decimals that 0.885 doesn't read as 1. */
const solAmount = (n: number) =>
  n.toLocaleString("en-US", { maximumFractionDigits: n >= 100 ? 0 : n >= 10 ? 1 : 3 });
