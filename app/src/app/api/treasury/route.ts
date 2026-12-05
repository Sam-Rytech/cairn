import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { SOURCE_DOWN, SourceError, TreasuryError, readTreasury, type TreasurySnapshot } from "@cairn/lib";

export const dynamic = "force-dynamic";

// Last good snapshot per multisig ("" = example mode). During a Solana or
// Phoenix outage the page keeps showing these, clearly marked as stale,
// instead of going blank. In-memory: a cold server simply has nothing to show.
const lastGood = new Map<string, TreasurySnapshot>();
const STALE_LIMIT_MS = 6 * 3_600_000;

export async function GET(req: Request) {
  const multisig = new URL(req.url).searchParams.get("multisig")?.trim() || process.env.DEMO_MULTISIG || undefined;
  if (multisig) {
    try { new PublicKey(multisig); } catch {
      return NextResponse.json({ error: "That isn't a Solana address. Paste the multisig address from the Squads app." }, { status: 400 });
    }
  }
  const key = multisig ?? "";
  try {
    const snap = await readTreasury(multisig);
    lastGood.set(key, snap);
    if (lastGood.size > 200) lastGood.delete(lastGood.keys().next().value!);
    return NextResponse.json(snap, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof TreasuryError) return NextResponse.json({ error: e.message }, { status: 404 });
    const down = e instanceof SourceError ? SOURCE_DOWN[e.source] : "Couldn't read live data from Solana or Phoenix just now.";
    console.error("treasury route", e);
    const prev = lastGood.get(key);
    if (prev && Date.now() - Date.parse(prev.at) < STALE_LIMIT_MS) {
      return NextResponse.json(
        { ...prev, stale: { reason: `${down} Showing the last numbers Cairn read.`, source: e instanceof SourceError ? e.source : null } },
        { headers: { "cache-control": "no-store" } },
      );
    }
    return NextResponse.json({ error: `${down} Try again in a minute.` }, { status: 503 });
  }
}
