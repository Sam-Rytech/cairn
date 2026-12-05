# Cairn — Day-by-day plan with hard gates

Deadline: **Tuesday 8 Dec 2026, 4:00 PM ET = 10:00 PM Lagos**. Internal submit target:
**6:00 PM Lagos, 8 Dec** (4 hours of buffer).
All times are Lagos (WAT, UTC+1). SOL-PERP trades 24/7, so weekends don't block Cairn.

Rule: a gate is binary. If it fails at its deadline, take the stated fallback; don't
"try one more thing" past the deadline.

---

## Day 0 — Fri 4 Dec (tonight) · Prove the risky path

| # | Task | Done when |
|---|---|---|
| 0.1 | Read Phoenix SDK pages: rise, register, accounts, native-sol-collateral, collateral, orders | Notes in progress.md |
| 0.2 | Claim Helius free month (sign up, message @bradyowen) | RPC URL in `.env` |
| 0.3 | Repo: `cairn/` monorepo (`app/`, `keeper/`, `lib/`), pin `@ellipsis-labs/rise` and `@sqds/multisig` exact versions | `pnpm i` clean |
| 0.4 | Script: create a 2-of-3 Squads v4 multisig on mainnet (your 3 wallets), fund vault with 0.3 SOL | Vault address logged |
| 0.5 | Script: register the **vault PDA** as Phoenix trader via build/send-register-ixs (member = fee payer) | Signature confirmed |

**GATE G0 (by 11:59 PM tonight):** vault registered as a Phoenix trader.
Fail → check whether Phoenix rejects off-curve authorities. If rejected, switch to
**Resin** (its Day 0 is tomorrow morning).

## Day 1 — Sat 5 Dec · Core loop on mainnet

| # | Task | Done when |
|---|---|---|
| 1.1 | Script: one Squads proposal = deposit 0.2 SOL collateral + `DelegateTrader(keeperKey)` | Executed, vault signs |
| 1.2 | If too large: transaction buffer or split into two proposals (deposit, then delegate) | Executed |
| 1.3 | Keeper script: open 0.2 SOL short as position authority | Position visible in trader snapshot |
| 1.4 | Verify keeper **cannot** withdraw (attempt fails) — screenshot for demo | Failure logged |
| 1.5 | `lib/phoenix.ts` + `lib/squads.ts` wrappers with typed functions | Unit tests for builders |
| 1.6 | Hedge math module + tests (runway, effective collateral, liquidation estimate) | Tests pass |

**GATE G1 (by 2:00 PM Sat):** proposal executed and keeper opened a short from the
vault's Phoenix account. Fail → 4:00 PM hard stop, then switch to Resin.

**GATE G1b (by 10:00 PM Sat):** keeper loop rebalances on a simulated treasury change
(add 0.05 SOL to collateral via proposal → keeper grows short).

## Day 2 — Sun 6 Dec · The app

| # | Task | Done when |
|---|---|---|
| 2.1 | Next.js app: connect wallet, enter multisig, show vault + runway | Renders real vault |
| 2.2 | Protect flow: register → build proposal → approve → execute, all in-app | Works end to end on mainnet |
| 2.3 | Live panel: hedge, PnL, health, funding 24h/7d, debt-ratio meter | Matches Phoenix numbers |
| 2.4 | Runway chart: hedged vs unhedged for last 7 days (from price + funding history) | Chart renders |
| 2.5 | Unwind flow: keeper closes → proposal withdraws to vault | Executed once |
| 2.6 | Deploy app (Vercel, non-US region not required for Phoenix; test from Lagos) and keeper (Render) | Public URLs |

**GATE G2 (by 11:00 PM Sun):** a stranger can open the URL, see the demo vault, and
read runway, hedge and funding correctly. Fail → cut 2.4 and 2.5 UI; keep scripts.

## Day 3 — Mon 7 Dec · Polish, safety, evidence

| # | Task | Done when |
|---|---|---|
| 3.1 | Keeper rules: "Always protect" / "Protect when paid", debt guard alerts | Toggle works |
| 3.2 | Decoded proposal preview (what members are signing, in plain words) | Shown before approve |
| 3.3 | Error states: RPC down, Phoenix API gap, insufficient SOL | Friendly messages |
| 3.4 | Stretch only if G2 was green by 6 PM Sun: guard program with on-chain size cap | Tests in LiteSVM |
| 3.5 | README: problem, how it works, what was built during hackathon, disclosures | Written |
| 3.6 | Record demo video (≤ 3 min) + technical walkthrough (≤ 5 min) | Uploaded |

**GATE G3 (by 10:00 PM Mon):** video recorded with a real mainnet transaction on screen.

## Day 4 — Tue 8 Dec · Submit

| Time | Task |
|---|---|
| 9 AM–1 PM | Fix only bugs found in the video; no new features |
| 1–4 PM | Fill submission form: links (GitHub, live demo, video), description, "built during hackathon" note, Helius/OrbitFlare mention if used |
| 4–6 PM | Submit. Re-open the live URL from a fresh browser; check the video plays |
| 6–10 PM | Buffer only. Edits allowed until close. |

---

## What to cut, in order, if behind
1. Guard program (3.4)
2. "Protect when paid" rule (keep "Always protect")
3. Runway history chart (keep current runway)
4. In-app approve (members approve in the Squads app instead)
Never cut: real mainnet proposal + keeper hedge + live numbers.
