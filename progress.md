# Cairn — Progress

Last updated: 4 Dec 2026, Day 0 session
Current day: **Day 0**
Deadline: 8 Dec 2026, 10:00 PM Lagos (internal target 6:00 PM)

## Gates

| Gate | Deadline (Lagos) | Status | Evidence |
|---|---|---|---|
| G0 — vault registered as Phoenix trader | Fri 4 Dec, 11:59 PM | ✅ Done 7 Dec (multisig + registration on mainnet, ~0.0296 SOL) | `pnpm verify:day0`: 13/13 checks pass (4 Dec) |
| G1 — proposal executed + keeper short open | Sat 5 Dec, 2:00 PM | ⏳ | |
| G1b — keeper rebalances | Sat 5 Dec, 10:00 PM | ⏳ | |
| G2 — public app works for a stranger | Sun 6 Dec, 11:00 PM | ⏳ | |
| G3 — demo video with mainnet tx | Mon 7 Dec, 10:00 PM | ⏳ | |
| Submitted | Tue 8 Dec, 6:00 PM | ⏳ | |

Status keys: ⏳ not started · 🔄 in progress · ✅ passed · ❌ failed (fallback taken)

## Unverified assumptions (close each with evidence)

| ID | Assumption | Status | Notes |
|---|---|---|---|
| U1 | Deposit + DelegateTrader fit in one Squads vault transaction | ✅ Closed (offline) | `pnpm probe:u1` with real Rise builders: propose tx (create + proposal + approve) 725 B, execute ≈541 B, limit 1232 B. Fallbacks not needed |
| U2 | Phoenix accepts vault PDA as authority end to end | Partly proven | 4 Dec: `build-register-ixs` for a random off-curve vault PDA returns 2 Phoenix ixs; signers = fee payer + Phoenix onboarder only, vault is read-only non-signer (`pnpm probe:register`). 4 Dec: full registration tx **simulated successfully against mainnet Phoenix** (sigVerify off, onboarder sig missing) — program accepts the PDA authority (`pnpm probe:cost`). Still to prove: real send; deposit + delegate via proposal (Day 1) |
| U3 | Native SOL deposit instructions | Mostly answered | Rise `buildNativeSolDepositFlow({authority, lamports, traderPdaIndex:0, subaccountIndex:0}, client)` → ReallocTrader (payer = authority) + System transfer (authority → trader account) + SyncNative. No wSOL. All signed by authority → fits a Squads vault tx (vault signs on execute). SyncNative clamps to caps: size with `nativeSolCollateralHeadroomLamports` |
| U4 | Squads v4 program ID + `@sqds/multisig` method names current | ✅ Closed | `@sqds/multisig@2.1.4`: program `SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf`; `rpc.multisigCreateV2`, `getVaultPda`, `getProgramConfigPda` typecheck. Creation fee read on-chain: 0 SOL (not 0.05) |
| U5 | `DelegateTrader(newPositionAuthority = vault)` revokes the keeper, and the vault can then place orders itself | Likely, not proven | No dedicated revoke ix in Rise 0.13. 5 Dec `pnpm probe:trader`: real undelegated Phoenix traders have `positionAuthority == authority`, and their order signer = `positionAuthority`, so delegating back to the vault restores the default state. Prove with the first real unwind after G1. Fallback if Phoenix rejects self-delegation: the keeper sends the closing buy itself (it still holds rights), then members delegate trading to a member's own wallet to cut the keeper out. The proposal is atomic, so a rejected revoke changes nothing |

## Task checklist

### Day 0
- [x] 0.1 Read Phoenix SDK pages (notes below)
- [ ] 0.2 Helius free month claimed
- [x] 0.3 Repo + pinned deps (pnpm workspace: lib, scripts, keeper; `pnpm typecheck` clean)
- [ ] 0.4 2-of-3 Squads multisig on mainnet — `pnpm multisig:create --yes`; create ix simulated OK on mainnet (cost ~0.002 SOL). Vault funding moved to Day 1 (`--fund`)
- [ ] 0.5 Vault registered as Phoenix trader — `pnpm vault:register`; exact signed wire tx checked (valid payer sig, empty onboarder slot, vault not a signer) and fails only on missing SOL; same ixs simulate OK with a funded payer (cost ~0.028 SOL)
- Not verifiable without SOL: Phoenix's `send-register-ixs` server accepting our legacy-format tx, and the live `multisigCreateV2` send

### Day 1
- [ ] 1.1 Proposal: deposit + delegate — code ready: `pnpm propose:protect --sol 0.1 [--yes]`, `pnpm approve:execute --index N [--yes]` (needs SOL)
- [x] 1.2 Fallback split — not needed (U1 fits)
- [ ] 1.3 Keeper opens short — `pnpm keeper:tick [--yes]` ready; order ix verified: keeper signs, vault does not (needs SOL)
- [ ] 1.4 Keeper withdraw attempt fails (screenshot) — `pnpm keeper:withdraw-attempt` (simulate) / `--yes` (on-chain failure for the demo). Builder runs; meaningful only after G1. Rise types state: "A position authority cannot sign this instruction"
- [x] 1.5 Typed wrappers — `lib/src/phoenixIxs.ts` (deposit, delegate, keeper order), `proposals.ts` (propose/approve/execute, tx sizing), `state.ts` (hedge state from snapshot)
- [x] 1.6 Hedge math + tests — `lib/src/hedge.ts`, `keeperLogic.ts`; `pnpm test` 31/31 pass

### Day 2
- [x] 2.1 App shell + runway — Next 16 app in `app/`; wallet connect (Wallet Standard), multisig input (URL + localStorage), vault SOL/USDC/threshold read live. Verified against a real 2-of-3 mainnet multisig (87FSQ…Fyqt)
- [~] 2.2 Protect flow in-app — built: wallet-signed register (via Phoenix send-register-ixs), propose deposit+delegate (member check, vault balance check), approve, execute; pending proposals decoded in plain words with unknown/withdraw/foreign-delegate flagged (also covers 3.2). Server builds unsigned txs only. Verified build/refusal paths against a real multisig; sign+send needs a wallet + SOL
- [x] 2.3 Live panel — position, entry, short P&L, live funding APR, liquidation estimate, Phoenix risk state, USDC debt-ratio meter (35% Cairn alert, 50% Phoenix sells SOL), keeper health via `/api/keeper` (proxies `KEEPER_URL/health`). Protected mode checked with a mocked snapshot only; real check after G1
- [x] 2.4 Runway chart — 7-day protected vs unprotected from Phoenix hourly mark + funding; crosshair tooltip, table view, CVD-checked palette
- [~] 2.5 Unwind flow — built: "Stop protection" proposal (DelegateTrader back to vault, then vault-signed market buy of the short) and "Withdraw SOL" proposal (WithdrawNativeSol → vault; refuses while short open, USDC debt, or deposit cooldown). Both decoded in plain words; sizes 773 B / 683 B (`pnpm probe:unwind`). Keeper stands down once trading rights are taken back. Sign+send needs G1 (see U5)
- [ ] 2.6 Deployed app + keeper

### Day 3
- [x] 3.1 Keeper rules + debt guard — rule toggle in the panel: a member signs a plain-text message in their wallet; keeper `POST /rule` checks ed25519 + on-chain membership + freshness + no replay, saves `keeper/rule.json`, logs the signer. "Protect when paid" has hysteresis (aside below −10% APR, back above −5%). Debt guard: alert at 35% in panel + optional `KEEPER_ALERT_WEBHOOK` (new alerts, repeat ≤ every 6 h); in-app "Pay down USDC debt" proposal (vault USDC → Ember → Phoenix DepositFunds, 1009 B, decoded in plain words). Live-checked: non-member, forged and stale signatures refused. Member happy path covered by unit tests only (no member key for a real multisig here)
- [x] 3.2 Decoded proposal preview — done with 2.2 (`describeInstructions`, tested)
- [x] 3.3 Error states — reads tagged by source; during a Solana/Phoenix outage the app serves the last good snapshot (≤ 6 h) with a "Not live" banner naming the service, else a 503 naming it (outage path checked by pointing RPC at a dead port). Wallet SOL checked before building (register ≈0.03, propose ≈0.01, approve/execute fee); send errors explained (no SOL, expired blockhash, network); keeper errors reworded (keeper key out of SOL, RPC/Phoenix not answering). `pnpm check:day3` replays the refusal checks against a running app + keeper
- [ ] 3.4 (stretch) Guard program — skipped: G2 not green (no SOL yet)
- [x] 3.5 README — problem, how it works, what was built, proven vs not yet, disclosures, run instructions
- [ ] 3.6 Videos

### Mainnet run (7 Dec)
- Vault funded 0.11 SOL: https://solscan.io/tx/4cVLGcAPSMLqXpmjfi2LBcSDDWoP9v2zYr7EUoPcGeeqVEZzg8nj5bWY3R8yETXCgEWe4Xsc3hHdZVv7knBdP9Ai
- Protect #1 proposed / approved / executed: 22i1hB8V… / 2jwtz8Kc… / 61rUCawa… (links in SUBMISSION.md). Phoenix shows 0.1 SOL collateral, risk healthy, position authority = keeper
- Keeper funded 0.006 SOL: https://solscan.io/tx/5PumQ9LSnzFAMz5hYtqCxgGu7RHCSyAHCRWbbgfqqoMFC1ZcbfNkvcBsfbPehNT1F8ha9yjZb2UsyJuptYdiquuT
- Keeper tick simulated OK: grow short 0 → 0.1 SOL
- **Incident 14:04–14:11 UTC:** keeper went live on Render and shorted 0.1 SOL four times (14:04, 14:05, 14:07, 14:09). Cause: snapshot gives `basePositionLots`, code read `basePositionUnits` (absent) → saw short 0 every tick. Stopped by KEEPER_LIVE=0. Fixed in 316a1e8 (read lots × 0.01; refuse to trade if size unreadable; quote collateral in 1e-6 USD lots). Bought back 0.30 SOL with `pnpm keeper:set-short --to 0.1 --yes`: https://solscan.io/tx/2KbQLEBVBXKEHnB9wtseL39HuPDmCZM8155GXPzxKuUjDEh5pCrgMVwrzfLAZQ3MbvaKP5PhEyjvXDi5Q1A8EBgz. Short back to 0.1 SOL (-10 lots), risk healthy. Total cost ≈ $0.036 (fees + spread). App and keeper both read 0.1 after redeploy. Keeper left at KEEPER_LIVE=0 for now
- First keeper short (live, from Render): https://solscan.io/tx/5MrLkN1AhA4JZbszFd7xNQQ3kMzBwfewdRisaLyyAYjDxZtnt3Ge34jdGC1o4BxjpZkXgd9bHWCLqddRMB2byGNi
- Script fixes: `pnpm fund --to vault|keeper --sol X [--yes]`; approve fee paid by member 1 (member 2 holds no SOL)

### Day 4
- [~] Bug fixes from video — no video yet. Pre-submit sweep done 5 Dec: `next build` passes, lockfile frozen-install OK, no secrets outside `keys/`. Fixed: in production the app no longer reads `keys/keeper.json` (the dynamic path made the bundler trace the whole repo, risking shipping the keeper secret); production needs `KEEPER_PUBKEY`
- [~] Submission form — draft in `SUBMISSION.md` with TODOs for links, tx signatures and the honest-status lines
- [~] Deployed: app live at https://cairn-gamma-ten.vercel.app (Vercel project `cairn`, root `app`, Node 24, env `KEEPER_PUBKEY` + `RPC_URL`). Keeper on Render free tier (`render.yaml`), `KEEPER_URL` set on Vercel 5 Dec; app reports it reachable. Fix needed for Vercel: pnpm override `rpc-websockets: 9.3.8` (9.3.9 require()s ESM-only uuid 14 → ERR_REQUIRE_ESM in serverless functions)
- [ ] Submitted + verified links

## Key addresses (fill in)

| Item | Value |
|---|---|
| Squads multisig | 9AgaeVEBBcrNo3RCtpRHbFaYVGFWmRRCkfPNjMRmZJvf (2-of-2, created 7 Dec, tx 5H291cPk8PmLbj7ynVHSHhy39g8WVyZ7WWDac9PD58uK4EWGWPxkg9VfJhDuQFfGzgq1UndWdYhXnLTTnJKsoBFc) |
| Vault PDA (index 0) | 8cJyQGMDkpjBDbgFb2mv2DymFyDsSidQajzcWMtgBYXy |
| Phoenix trader account | Bz8qiXqKduAokDDsWeFJAcFFAzsbunNYL3KR5bJtSAuz (registered 7 Dec, tx 41o1rxmFe9TwLhTxiWanTS1xMd7srHiR4T1hZK1XCPgM4YkYxjMG5mtbRsJpbEESPF4JTjzxhrKX4Dxktj1LxJkZ) |
| Member 1 (creator / fee payer, local) | 2g8wTDF5jdc3ETBxNptig9H3W3Q6wxH28CJtuSJXrqjT |
| Member 2 (local) | 9JJbNYLJTY616mi55tZ3GGJW2WYPFW6Sr3WWNut6KJQE |
| Keeper (position authority) | 6zg9mCVcxeZ8pHWDDjENosjhvYNhrwNnDc46gtEN3BLK |
| Demo app URL | https://cairn-gamma-ten.vercel.app |
| Keeper health URL | https://cairn-keeper.onrender.com/health (Render free web service, simulate-only, watching the demo multisig until ours exists) |
| GitHub | https://github.com/Sam-Rytech/cairn (public) |

## Decision log

| Date | Decision | Why |
|---|---|---|
| 4 Dec | Name: Cairn | Non-literal; a cairn marks the trail and doesn't move |
| 4 Dec | MVP hedges only SOL deposited to Phoenix (1:1) | Far from liquidation; simplest to explain |
| 4 Dec | No custom program in MVP; guard program is stretch | Depth comes from Squads + Phoenix integration |
| 4 Dec | Pin `@ellipsis-labs/rise@0.13.0` (not 0.7.4), `@sqds/multisig@2.1.4`, `@solana/web3.js@1.98.4`, `@solana/kit@8.6.0` | Latest at install; Squads SDK needs web3.js v1 |
| 4 Dec | Scripts build txs with web3.js v1; Rise used for API + Phoenix ix builders | One tx library for Squads + register path |
| 4 Dec | Two members are local keys, third = Phantom via `EXTRA_MEMBERS` | Scripts can reach the 2-of-3 threshold alone; demo still shows a human wallet |

## Phoenix SDK notes (0.1)

- Phoenix program `EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih`; global config `2zskx2iyCvb6Stg7RBZkt1f6MrF4dpYtMG3yMvKwqtUZ`.
- Register: `client.api.exchange().buildRegisterIxs({traderAuthority, txFeePayer, maxPositions?})` → ixs as `{programId, keys, data: number[]}`; sign as fee payer, send base64 wire to `sendRegisterIxs({transaction, traderAuthority, txFeePayer})`. Server adds onboarder sig, simulates, submits. PDA/subaccount index must be 0.
- Delegate: `client.ixs.buildDelegateTrader({traderWallet, traderPdaIndex, traderSubaccountIndex, newPositionAuthority})`; current authority signs; revoke = delegate again (no dedicated revoke documented). Cairn revokes by delegating back to the vault (U5).
- Keeper order: `client.orderPackets.buildMarketOrderPacket({symbol, side, baseUnits})` then `client.ixs.placeMarketOrder({authority, positionAuthority, symbol, orderPacket})` (docs inconsistent; check types on Day 1).
- State: `client.api.traders().getTraderStateSnapshot(authority, {traderPdaIndex: 0})`; HTTP margin block has effectiveCollateral, riskState, etc.
- Withdraw: authority (vault) only; cooldown `lastDepositSlot + cooldownPeriodInSlots`.

## Day 1 notes

- Rise standalone flows (`buildNativeSolDepositFlow`) need a `PhoenixInstructionClient`, not `client.ixs`: built in `phoenixIxClient()` from `resolvePhoenixBuilderAddresses()` + RPC account reads.
- Deposit = ReallocTrader (vault pays rent) + System transfer + SyncNative; DelegateTrader = 1 ix; all signed by the vault only.
- Keeper order uses `client.ixs.buildPlaceMarketOrder({authority: vault, positionAuthority: keeper, ...})`; symbol "SOL".
- To verify with a live position: `basePositionUnits` sign convention (assumed negative = short in `readHedgeState`); whether IOC orders support a reduce-only flag (keeper currently relies on sizing rules).
- Liquidation math uses a placeholder 2% maintenance rate; read the real one from market params.
- Keeper inputs are live: mark from `/v1/market/SOL/stats/latest`; trailing 24h funding = mean(`fundingAmountPerUnit / markPrice`) from `/v1/funding/overview/SOL` (positive = shorts paid). 5 Dec check: 10.9% APR, matches API `annualized_funding_rate` 10.9.
- USDC debt ratio = max(0, −quote collateral) ÷ SOL collateral value. ASSUMPTION: confirm against liquidations.md.
- Keeper service: `pnpm keeper:loop` (60 s ticks, `keeper/events.jsonl`, `GET /health`, `GET /events` on PORT 8787). Simulates unless `KEEPER_LIVE=1`; no overlapping ticks; after a live order waits one interval before trading again. Smoke-tested against an unregistered vault.
- G1b prep: rebalance on added collateral is covered by `decide()` tests; needs a live run after G1.

## Day 2 notes

- App: `pnpm --filter @cairn/app dev` (or the `cairn-app` preview config). Page modes: example (no multisig: 1,000 SOL protected 7 days ago, live prices), unprotected (real vault, shows what protection would keep), protected (real position).
- Runway shown as a calendar trail with a cairn marker; price slider stresses the unprotected case (demo step 2).
- Workspace now uses `moduleResolution: Bundler` and extensionless imports in `lib/src` (Turbopack can't map `.js` → `.ts`). `@solana/web3.js` bumped to 1.99.0 (wallet adapter peer).
- Local TLS: Avast intercepts HTTPS (5 Dec retest: plain `node` from the shell now connects without it, but the preview-launched dev server still fails, so the setting stays). Node processes need `NODE_EXTRA_CA_CERTS=C:/ProgramData/Avast Software/Avast/wscert.pem` (shell already has it; set in `.claude/launch.json`). Not needed on Vercel/Render.
- `next build` passes (Turbopack and webpack).
- Errors: invalid address, empty address, non-Squads account each get a plain message; transient 5xx keeps the last data on screen.

- Server env for deploy: `RPC_URL`, `KEEPER_PUBKEY` (public key only), `KEEPER_URL` (keeper service base URL, default `http://localhost:8787`), optional `DEMO_MULTISIG`.
- Unwind (5 Dec): who may trade is read from the on-chain Trader account (`readTraderAccount` → `positionAuthority`); the API snapshot doesn't carry it. Snapshot now includes `hedge.tradingAuthority` and `hedge.cooldown`. Phoenix has no reduce-only flag, so the stop proposal buys back exactly the current short size, and the revoke runs first in the same transaction so the keeper can't reopen the short in between.
- Phoenix ix layouts used by the decoder (Rise 0.13): DelegateTrader key 5 = new position authority; PlaceMarketOrder key 3 = signer, data[9] side (0 buy / 1 sell), data[11..19] base lots; WithdrawNativeSol key 6 = destination, data[9..17] lamports. Pinned by tests in `describe.test.ts` (45 tests pass).
- Withdraw note: Rise types mention an exchange-wide withdrawal throttle; a large withdraw may queue.

## Day 3 notes

- Tests: 67 passing (`pnpm test`), workspace typecheck clean.
- New env: `KEEPER_ALERT_WEBHOOK` (keeper, optional), `KEEPER_URL` (app). `keeper/rule.json` is git-ignored local state.
- USDC top-up uses Rise `buildDepositFlow`: ATA create-idempotent (vault pays ~0.002 SOL rent once) → Ember deposit (USDC → Phoenix canonical token) → DepositFunds. Amounts at data[8..16], 6 decimals.
- Rule change is one member, not threshold: the rule can't move funds. Disclosed in README.
- Still open for the video (3.6, G3): needs a real mainnet transaction on screen, so it's blocked on SOL like G0–G2.

## Blockers / questions

- **No SOL yet.** G0 needs only ~0.035 SOL in member 1 (registration 0.0279 incl. rent, multisig rent ~0.003, fees). Day 1 needs ~0.1 more for collateral + keeper fees. Total to finish the project ≈ 0.15 SOL.
- Add your Phantom pubkey to `EXTRA_MEMBERS` in `.env` for 2-of-3 (otherwise it creates 2-of-2).
- Helius RPC (0.2) still to claim; public RPC works for Day 0 scripts.

## Live numbers to quote in the demo (refresh on Day 3)

| Metric | Value | Measured |
|---|---|---|
| SOL funding to shorts, 7d | ~5–12% APR | 4 Dec, Phoenix API |
| SOL 24h move | −9.4% | 4 Dec, phoenix.trade |
| SOL mark | $56.28 (prev day $69.77, −19%) | 5 Dec, Phoenix API |
| SOL funding to shorts, current | 10.9% APR | 5 Dec, Phoenix API |
