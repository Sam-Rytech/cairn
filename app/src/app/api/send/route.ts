import { NextResponse } from "next/server";
import { Transaction } from "@solana/web3.js";
import { classifyChainError, explainSendError, getVaultPda, phoenix } from "@cairn/lib";
import { BadRequest, connection, parseKey } from "@/lib/server";

export const dynamic = "force-dynamic";

/** Relay a wallet-signed transaction. Registration goes via Phoenix, which adds its onboarder signature. */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { tx?: string; kind?: "register" | "standard"; multisig?: string; wallet?: string };
    if (!body.tx || body.tx.length > 4000) throw new BadRequest("Missing or oversized transaction.");
    const raw = Buffer.from(body.tx, "base64");
    let tx: Transaction;
    try { tx = Transaction.from(raw); } catch { throw new BadRequest("That isn't a valid signed transaction. Prepare the step again and sign it in your wallet."); }

    if (body.kind === "register") {
      const ms = parseKey(body.multisig, "The multisig address");
      const wallet = parseKey(body.wallet, "The wallet address");
      const sent = await phoenix().api.exchange().sendRegisterIxs({
        transaction: body.tx,
        traderAuthority: getVaultPda(ms, 0).toBase58(),
        txFeePayer: wallet.toBase58(),
      });
      return NextResponse.json({ signature: sent.signature });
    }

    if (!tx.verifySignatures(true)) throw new BadRequest("The transaction is missing a signature. Sign it in your wallet and try again.");
    const c = connection();
    const signature = await c.sendRawTransaction(raw, { skipPreflight: false, preflightCommitment: "confirmed" });
    const conf = await c.confirmTransaction(signature, "confirmed");
    if (conf.value.err) return NextResponse.json({ error: `Transaction failed on-chain: ${JSON.stringify(conf.value.err)}`, signature }, { status: 400 });
    return NextResponse.json({ signature });
  } catch (e) {
    if (e instanceof BadRequest) return NextResponse.json({ error: e.message }, { status: 400 });
    const msg = e instanceof Error ? e.message : String(e);
    console.error("send route", e);
    const plain = explainSendError(msg);
    if (plain) return NextResponse.json({ error: plain }, { status: classifyChainError(msg) === "network" ? 503 : 400 });
    return NextResponse.json({ error: `Solana rejected the transaction. Details: ${msg.slice(0, 300)}` }, { status: 400 });
  }
}
