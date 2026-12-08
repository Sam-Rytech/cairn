import { NextResponse } from "next/server";
import { getSolMarket } from "@cairn/lib";

// The landing page only needs today's SOL price, not a whole treasury read. One Phoenix call,
// shared through the CDN for 30 s so a burst of visitors costs one request.
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const m = await getSolMarket();
    return NextResponse.json(
      { market: { markPrice: m.markPrice, aprToShorts: m.aprToShorts } },
      { headers: { "cache-control": "public, s-maxage=30, stale-while-revalidate=300" } },
    );
  } catch {
    return NextResponse.json({ error: "Price unavailable" }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
