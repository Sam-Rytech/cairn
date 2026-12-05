import { NextResponse } from "next/server";
import { listProposals } from "@cairn/lib";
import { BadRequest, connection, keeperPubkey, parseKey } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const ms = parseKey(new URL(req.url).searchParams.get("multisig"), "The multisig address");
    const keeper = keeperPubkey();
    return NextResponse.json({ keeper: keeper?.toBase58() ?? null, proposals: await listProposals(connection(), ms, keeper) }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof BadRequest) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error("proposals route", e);
    return NextResponse.json({ error: "Couldn't read proposals right now." }, { status: 502 });
  }
}
