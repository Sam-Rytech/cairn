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
  type Row = [string, React.ReactNode, string?];
  const rows: Row[] = [
    ["Short on Phoenix", fmtSol(p.shortSol), vm.example ? "Example" : undefined],
    ["Short gain or loss", <span key="pnl" className={pnl >= 0 ? "pos" : "neg"}>{pnl >= 0 ? "+" : "−"}{fmtUsd(Math.abs(pnl))}</span>],
    ["Funding to shorts", <span key="apr" className={apr >= 0 ? "pos" : "neg"}>{apr >= 0 ? "Earning " : "Paying "}{fmtPct(Math.abs(apr))}/yr</span>],
    ["Liquidation price", Number.isFinite(vm.liq) ? <>{fmtUsd(vm.liq)} <span className="muted">({(vm.liq / vm.mark).toFixed(1)}×)</span></> : "None at this size"],
  ];
  const more: Row[] = [
    ["SOL protected", fmtSol(p.collateralSol)],
    ["Entry price", fmtUsd(vm.entry)],
    ["SOL now", fmtUsd(vm.mark)],
  ];
  if (!vm.example && snap.hedge?.riskState) more.push(["Phoenix risk state", snap.hedge.riskState]);
  if (!vm.example && vm.totalSol > 0) more.push(["Share of SOL protected", fmtPct(vm.protectedShare)]);
  const debt = !vm.example && snap.hedge ? usdcDebtRatio(snap.hedge.quoteCollateralUsd, snap.hedge.protectedSol, vm.mark) : null;
  // A worrying debt stays in view; a small one sits with the other detail.
  const debtLoud = debt != null && (!Number.isFinite(debt) || debt >= 0.35);
  const list = (rs: Row[]) => (
    <dl>
      {rs.map(([k, v, note]) => (
        <div key={k} className="row">
          <dt>{k}{note && <span className="note">{note}</span>}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );

  return (
    <section className="panel" aria-labelledby="panel-title">
      <h2 id="panel-title">Position</h2>
      {list(rows)}
      {debtLoud && <DebtMeter ratio={debt!} />}
      <details className="more">
        <summary>More detail</summary>
        {list(more)}
        {debt != null && !debtLoud && <DebtMeter ratio={debt} />}
      </details>
      {!vm.example && snap.vault && <KeeperHealth vault={snap.vault.address} multisig={snap.multisig?.address} members={snap.multisig?.members} />}
    </section>
  );
}
