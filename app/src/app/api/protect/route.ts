import { NextResponse } from "next/server";
import {
  FlowError, buildApproveForWallet, classifyChainError, buildExecuteForWallet, buildProtectProposal, buildRegisterForWallet, buildStopProposal, buildTopUpProposal, buildWithdrawProposal,
} from "@cairn/lib";
import { BadRequest, connection, keeperPubkey, parseKey } from "@/lib/server";

export const dynamic = "force-dynamic";

/** Build an UNSIGNED transaction for the connected wallet to sign. */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { action?: string; multisig?: string; wallet?: string; sol?: number; usdc?: number; index?: string };
    const c = connection();
    const ms = parseKey(body.multisig, "The multisig address");
    const wallet = parseKey(body.wallet, "The wallet address");
    switch (body.action) {
      case "register":
        return NextResponse.json(await buildRegisterForWallet(c, ms, wallet));
      case "propose": {
        const keeper = keeperPubkey();
        if (!keeper) throw new BadRequest("The Cairn keeper isn't configured on this server (set KEEPER_PUBKEY).");
        return NextResponse.json(await buildProtectProposal(c, ms, wallet, Number(body.sol), keeper));
      }
      case "stop":
        return NextResponse.json(await buildStopProposal(c, ms, wallet, keeperPubkey() ?? undefined));
      case "withdraw":
        return NextResponse.json(await buildWithdrawProposal(c, ms, wallet, body.sol ? Number(body.sol) : undefined, keeperPubkey() ?? undefined));
      case "topup":
        return NextResponse.json(await buildTopUpProposal(c, ms, wallet, Number(body.usdc), keeperPubkey() ?? undefined));
      case "approve":
      case "execute": {
        const index = BigInt(String(body.index ?? "0"));
        if (index <= 0n) throw new BadRequest("Missing proposal number.");
        const fn = body.action === "approve" ? buildApproveForWallet : buildExecuteForWallet;
        return NextResponse.json(await fn(c, ms, wallet, index));
      }
      default:
        throw new BadRequest("Unknown action.");
    }
  } catch (e) {
    if (e instanceof FlowError || e instanceof BadRequest) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error("protect route", e);
    const msg = e instanceof Error ? e.message : String(e);
    const error = classifyChainError(msg) === "network"
      ? "Solana or Phoenix didn't answer while Cairn was preparing this. Nothing was signed or sent; try again in a minute."
      : "Couldn't build the transaction. Solana or Phoenix may be busy; try again.";
    return NextResponse.json({ error }, { status: 502 });
  }
}
