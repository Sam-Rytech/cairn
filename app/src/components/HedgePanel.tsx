"use client";
import { fmtPct, fmtSol, fmtUsd, type Snapshot, type ViewModel } from "@/lib/model";
import { shortPnlUsd, usdcDebtRatio } from "@cairn/lib/hedge";
import { DebtMeter, KeeperHealth } from "./HealthBits";

/** Plain list of the live position. Values in text ink; colour only for state. */
export function HedgePanel({ snap, vm }: { snap: Snapshot; vm: ViewModel }) {
  const p = vm.treasury.position;
  const pnl = shortPnlUsd(p, vm.mark);
  const apr = snap.market.aprToShorts;
  if (vm.mode === "unprotected") {
    return (
      <section className="panel" aria-labelledby="panel-title">
        <h2 id="panel-title">Position</h2>
        <p className="muted">No SOL is protected yet. Protecting all {fmtSol(vm.totalSol)} today would mean:</p>
        <dl>
          <div className="row"><dt>Short on Phoenix</dt><dd>{fmtSol(p.shortSol)}</dd></div>
          <div className="row"><dt>Locked value</dt><dd>{fmtUsd(p.collateralSol * vm.mark)}</dd></div>
          <div className="row"><dt>Funding to shorts now</dt><dd className={apr >= 0 ? "pos" : "neg"}>{apr >= 0 ? "Earning " : "Paying "}{fmtPct(Math.abs(apr))} a year</dd></div>
          <div className="row"><dt>Liquidation price</dt><dd>{Number.isFinite(vm.liq) ? <>{fmtUsd(vm.liq)} <span className="muted">({(vm.liq / vm.mark).toFixed(1)}× today)</span></> : "None at this size"}</dd></div>
        </dl>
        {snap.vault && <KeeperHealth vault={snap.vault.address} multisig={snap.multisig?.address} members={snap.multisig?.members} />}
      </section>
    );
  }
  const rows: [string, React.ReactNode, string?][] = [
    ["SOL protected", fmtSol(p.collateralSol), vm.example ? "Example" : undefined],
    ["Short on Phoenix", fmtSol(p.shortSol)],
    ["Entry price", fmtUsd(vm.entry)],
    ["SOL now", fmtUsd(vm.mark)],
    ["Short gain or loss", <span key="pnl" className={pnl >= 0 ? "pos" : "neg"}>{pnl >= 0 ? "+" : "−"}{fmtUsd(Math.abs(pnl))}</span>],
    ["Funding to shorts now", <span key="apr" className={apr >= 0 ? "pos" : "neg"}>{apr >= 0 ? "Earning " : "Paying "}{fmtPct(Math.abs(apr))} a year</span>],
    ["Liquidation price", Number.isFinite(vm.liq) ? <>{fmtUsd(vm.liq)} <span className="muted">({(vm.liq / vm.mark).toFixed(1)}× today)</span></> : "None at this size"],
  ];
  if (!vm.example && snap.hedge?.riskState) rows.push(["Phoenix risk state", snap.hedge.riskState]);
  if (!vm.example && vm.totalSol > 0) rows.push(["Share of SOL protected", fmtPct(vm.protectedShare)]);

  return (
    <section className="panel" aria-labelledby="panel-title">
      <h2 id="panel-title">Position</h2>
      <dl>
        {rows.map(([k, v, note]) => (
          <div key={k} className="row">
            <dt>{k}{note && <span className="note">{note}</span>}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {!vm.example && snap.hedge && (
        <DebtMeter ratio={usdcDebtRatio(snap.hedge.quoteCollateralUsd, snap.hedge.protectedSol, vm.mark)} />
      )}
      {!vm.example && snap.vault && <KeeperHealth vault={snap.vault.address} multisig={snap.multisig?.address} members={snap.multisig?.members} />}
    </section>
  );
}
