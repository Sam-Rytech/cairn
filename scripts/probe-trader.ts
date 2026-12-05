// Check the on-chain Trader decoder against real Phoenix traders: take recent
// public SOL fills, find each PlaceMarketOrder's trader account, decode it, and
// confirm our PDA derivation and positionAuthority reading agree with chain.
import { Connection } from "@solana/web3.js";

import { PHOENIX_API_URL, RPC_URL, decodeTraderAccount, traderAccountAddress } from "@cairn/lib";

const c = new Connection(RPC_URL(), "confirmed");
const PHX = "EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih";
const fills = (await (await fetch(`${PHOENIX_API_URL()}/v1/trades/SOL/fills?limit=8`)).json()) as { data: { transactionSignature: string }[] };
const seen = new Set<string>();
let checked = 0;
for (const f of fills.data) {
  if (checked >= 3) break;
  // Some fills use newer transaction versions this web3.js can't read; skip those.
  const tx = await c.getTransaction(f.transactionSignature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" }).catch(() => null);
  if (!tx) continue;
  const keys = tx.transaction.message.getAccountKeys({ accountKeysFromLookups: tx.meta?.loadedAddresses });
  for (const ix of tx.transaction.message.compiledInstructions) {
    if (keys.get(ix.programIdIndex)?.toBase58() !== PHX || ix.data[0] !== 90) continue; // PlaceMarketOrder
    const signer = keys.get(ix.accountKeyIndexes[3]!)!;
    const traderAcc = keys.get(ix.accountKeyIndexes[4]!)!;
    if (seen.has(traderAcc.toBase58())) continue;
    seen.add(traderAcc.toBase58());
    const info = await c.getAccountInfo(traderAcc);
    if (!info) continue;
    const t = decodeTraderAccount(info.data);
    const authority = t.authority;
    const positionAuthority = t.positionAuthority;
    const derived = t.traderPdaIndex === 0 && t.traderSubaccountIndex === 0 ? await traderAccountAddress(authority) : null;
    console.log(`trader account ${traderAcc.toBase58()}`);
    console.log(`  authority          ${authority.toBase58()}`);
    console.log(`  positionAuthority  ${positionAuthority.toBase58()} ${positionAuthority.equals(authority) ? "(= authority, not delegated)" : "(DELEGATED)"}`);
    console.log(`  order signer       ${signer.toBase58()} ${signer.equals(positionAuthority) ? "= positionAuthority ✓" : signer.equals(authority) ? "= authority" : "≠ either ✗"}`);
    console.log(`  pda/sub            ${t.traderPdaIndex}/${t.traderSubaccountIndex}  lastDepositSlot ${t.lastDepositSlot}`);
    if (derived) console.log(`  derived PDA        ${derived.equals(traderAcc) ? "matches ✓" : `MISMATCH ${derived.toBase58()} ✗`}`);
    checked++;
  }
}
console.log(`\nChecked ${checked} trader account(s).`);
process.exit(0);
