import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Forward a member's wallet-signed rule change to the keeper. The keeper does
 * all the checking (signature, multisig membership, freshness); this route only
 * passes it on and turns "keeper down" into a plain message.
 */
export async function POST(req: Request) {
  const base = (process.env.KEEPER_URL ?? "http://localhost:8787").replace(/\/$/, "");
  let body: string;
  try { body = JSON.stringify(await req.json()); } catch { return NextResponse.json({ error: "Bad request." }, { status: 400 }); }
  try {
    const res = await fetch(`${base}/rule`, { method: "POST", headers: { "content-type": "application/json" }, body, signal: AbortSignal.timeout(15_000) });
    return NextResponse.json(await res.json(), { status: res.status });
  } catch {
    return NextResponse.json({ error: "The keeper isn't reachable right now, so the rule wasn't changed. Try again in a minute." }, { status: 502 });
  }
}
