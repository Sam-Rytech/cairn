import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const keeperBase = () => (process.env.KEEPER_URL ?? "http://localhost:8787").replace(/\/$/, "");

/**
 * Proxy the keeper's GET /health so the browser never needs the keeper's
 * address and a down keeper reads as "not reachable", not a page error.
 */
export async function GET() {
  try {
    const res = await fetch(`${keeperBase()}/health`, { cache: "no-store", signal: AbortSignal.timeout(3000) });
    if (!res.ok) return NextResponse.json({ reachable: false });
    const h = (await res.json()) as {
      ok: boolean; live: boolean; vault: string; multisig?: string; keeper: string;
      rule?: "always" | "whenPaid"; ruleSetBy?: string | null; ruleSetAt?: string | null; alertsWebhook?: boolean;
      last?: { at: string; ok: boolean; error?: string; decision?: { action: { kind: string; side?: string; sizeSol?: number; reason?: string }; alerts: string[] } };
    };
    return NextResponse.json(
      {
        reachable: true,
        ok: h.ok,
        live: h.live,
        vault: h.vault,
        multisig: h.multisig ?? null,
        keeper: h.keeper,
        rule: h.rule ?? "always",
        ruleSetBy: h.ruleSetBy ?? null,
        ruleSetAt: h.ruleSetAt ?? null,
        alertsWebhook: !!h.alertsWebhook,
        lastAt: h.last?.at ?? null,
        lastError: h.last?.ok === false ? (h.last.error ?? "unknown error") : null,
        lastAction: h.last?.decision?.action ?? null,
        alerts: h.last?.decision?.alerts ?? [],
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ reachable: false });
  }
}
