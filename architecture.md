# Cairn — Architecture

> Keep your team's runway steady. Cairn locks the dollar value of a SOL treasury
> with a hedge on Phoenix, while the funds never leave the team's Squads multisig.

Hackathon: Solana Foundation — Perps and Prediction Markets (main track)
Network: Solana **mainnet** (Phoenix has no documented devnet)
Status: design, 4 Dec 2026

---

## 1. The problem in one paragraph

A Solana team holds its treasury in SOL inside a Squads multisig and pays salaries in
dollars. When SOL falls, months of runway disappear without anyone spending a cent.
Their options today are to sell SOL (losing upside and creating a taxable event) or hand
it to a pooled protocol (custody and smart-contract risk, the fear that grew after
Drift's ~$285M multisig-signing exploit in April 2026). Cairn lets the multisig hedge
its SOL on Phoenix from an account the multisig itself owns, so runway stays steady
and the money never leaves the team's control.

## 2. Core idea (plain words)

1. The Squads vault becomes a Phoenix trader. Phoenix allows the trader's owner to be
   a program address (an "off-curve PDA"), which is exactly what a Squads vault is.
2. The team approves one multisig proposal that deposits SOL as collateral and hands
   **trading rights only** to a Cairn keeper key (Phoenix `DelegateTrader`).
3. The keeper opens a short SOL perp equal to the SOL being protected. If SOL falls,
   the short gains; if SOL rises, the short loses but the SOL collateral gains.
   Net dollar value stays roughly flat.
4. Withdrawals still require the multisig. The keeper can trade, never withdraw.

## 3. Verified primitives (what this depends on)

| Primitive | Status | Source |
|---|---|---|
| Phoenix trader authority may be an off-curve PDA; it does not sign registration | Documented | docs.phoenix.trade/sdk/register.md |
| No-referral onboarding: `POST /v1/exchange/build-register-ixs` → sign → `POST /v1/exchange/send-register-ixs` (fee payer must not be the Phoenix onboarder) | Documented | same |
| `DelegateTrader` sets `position_authority`; current authority signs, new one does not | Documented | docs.phoenix.trade/sdk/accounts.md |
| Native SOL collateral, weighted at 80% | Documented + news (live since 16 Sep 2026) | Phoenix docs index, Solana Compass |
| Automatic SOL→USDC conversion when USDC debt ratio > 50% (default) | Documented | docs.phoenix.trade/phoenix/margin-and-risk/liquidations.md |
| SOL-PERP: lot 0.01 SOL, tick $0.01, OI cap 321,646 SOL, max liquidation size 5,000 SOL, 25x | Read from Market Parameters page, 4 Dec 2026 | docs.phoenix.trade/phoenix/market-parameters |
| Funding: hourly, crypto I = 0.01%/8h, R = 0.05%, m = 1 | Documented | funding-rate.md |
| Live SOL funding paid to shorts ≈ 5–12% APR (one negative day) over last 7 days | Measured from `/v1/funding/overview/SOL`, 4 Dec 2026 | Phoenix public API |
| Public API reachable from browser in Lagos (no geo block on site) | Tested 4 Dec 2026 | — |
| Squads v4: vault PDA signs proposed instructions on execute | Documented | Squads docs |
| `PlaceMarketOrderDelegated` CPI helper exists (for optional on-chain guard) | Documented | docs.phoenix.trade/sdk/on-chain-programs.md |

### Unverified — must be proven on Day 0 (kill gates)

- **U1.** A Squads v4 vault transaction can carry Phoenix deposit + `DelegateTrader`
  within Solana's transaction size limit (fallback: Squads transaction buffers / two
  proposals).
- **U2.** Phoenix accepts the vault PDA as trader authority end to end (registration,
  deposit, delegation).
- **U3.** Exact instructions for native SOL deposit (read `/sdk/native-sol-collateral.md`).
- **U4.** Squads v4 program ID and SDK method names (`@sqds/multisig`) match current docs.

## 4. System overview

```
                     ┌────────────────────────────────────────┐
                     │            Cairn Web App (Next.js)      │
                     │  Connect vault · Runway view · Protect  │
                     │  Proposal builder · History · Unwind    │
                     └───────┬───────────────┬────────────────┘
                             │               │
              builds proposals│               │ reads state
                             ▼               ▼
   ┌────────────────────┐   ┌──────────────────────────────┐
   │ Squads v4 program  │   │ Cairn API (Node, small)       │
   │ multisig + vault   │   │ - Phoenix data (Rise SDK)     │
   │ members approve    │   │ - funding history cache       │
   └─────────┬──────────┘   │ - runway math                 │
             │ execute       └──────────────┬───────────────┘
             ▼ (vault signs)                │
   ┌────────────────────────────────────────▼───────────────┐
   │                 Phoenix (mainnet)                        │
   │  Trader account (authority = vault PDA)                  │
   │  SOL collateral · short SOL-PERP · position authority    │
   └─────────▲───────────────────────────────────────────────┘
             │ trades only (position authority)
   ┌─────────┴──────────┐
   │ Cairn Keeper (Node)│  sizes / rebalances hedge, applies rules,
   │ hot key, no funds  │  never withdraws
   └────────────────────┘
```

## 5. Components

### 5.1 Web app (Next.js 15 + TypeScript + Tailwind)
- **Connect:** wallet adapter (Phantom, Solflare) for the member; paste or pick a
  Squads multisig address; derive vault PDA (index 0).
- **Runway view:** vault SOL + USDC, monthly burn (user input), runway months
  unhedged vs hedged, chart of the last 7/30 days "what if hedged".
- **Protect flow:**
  1. Register vault as Phoenix trader (member pays fee; no multisig needed — the
     authority does not sign registration).
  2. Build proposal: deposit X SOL from vault to Phoenix + `DelegateTrader(keeper)`.
  3. Members approve in Cairn or in the Squads app.
  4. Execute → keeper opens the hedge automatically.
- **Live panel:** hedge size, SOL price, hedge PnL, collateral, health tier, funding
  earned/paid (24h, 7d), auto-conversion risk meter.
- **Unwind:** keeper closes hedge (reduce-only); proposal withdraws collateral back
  to vault.

### 5.2 Squads adapter (`lib/squads.ts`)
- `@sqds/multisig` (pin exact version on install).
- `getVaultPda(multisig, 0)`, `vaultTransactionCreate`, `proposalCreate`,
  `proposalApprove`, `vaultTransactionExecute`.
- Large transactions: transaction buffer path if U1 fails.
- Use an Address Lookup Table for Phoenix accounts if size is tight.

### 5.3 Phoenix adapter (`lib/phoenix.ts`)
- `@ellipsis-labs/rise` (latest seen v0.7.4, 30 Oct 2026; **pin exact**).
- Client: `apiUrl: https://perp-api.phoenix.trade`, mainnet RPC (Helius free
  Developer plan for the month).
- Functions: `buildRegisterIxs`, `sendRegisterIxs`, native SOL deposit ixs,
  `DelegateTrader` ix, `getTraderStateSnapshot(vault, {traderPdaIndex: 0})`,
  market order builders (keeper), funding overview.
- Pattern from Rise docs: HTTP snapshot → WS subscribe → apply deltas → reconcile
  after reconnects or sequence gaps.

### 5.4 Keeper (`keeper/`, Node, runs on Render or Railway free tier)
- Holds only the position-authority key (funded with ~0.05 SOL for fees).
- Loop every 60 s:
  1. Read vault SOL, Phoenix collateral, position, mark, funding.
  2. Target short = protected SOL × hedge ratio (default 1.0).
  3. If |current − target| > 2% of target → market order to adjust (reduce-only
     when shrinking).
  4. Funding rule (team chooses): **Always protect** (default) or **Protect when
     paid** (step aside if trailing 24h funding < −10% APR; alert first).
  5. Debt guard: if USDC debt ratio > 35%, alert and propose a USDC top-up proposal
     (stays below Phoenix's 50% auto-conversion trigger).
- Writes an event log (JSON) the app displays.
- Safety limits in code: max order size = protected SOL; never increases a long; no
  withdraw instructions are ever built.

### 5.5 Optional depth (stretch, only if Day 2 ends green)
- **Guard program** (Pinocchio 0.9.4): position authority = a PDA of the guard
  program; it calls `PlaceMarketOrderDelegated` via CPI only if size ≤ the on-chain
  cap set by the multisig. Turns "the keeper promises" into "the chain enforces".

## 6. Hedge math

Let Q = SOL deposited as collateral and hedged, S0 = entry price, S = current price.

- Short notional = Q × S0.
- Effective collateral ≈ 0.8 × Q × S − (S − S0) × Q (+ funding).
- Effective collateral reaches zero only near S ≈ 5 × S0, so a 1:1 hedge on deposited
  SOL is far from liquidation in normal markets.
- Dollar value of (collateral SOL + short PnL) ≈ Q × S0 ± funding ± fees.
- Runway (months) = (dollar value of protected SOL + unprotected assets) ÷ monthly burn.

MVP hedges only the SOL deposited to Phoenix (simplest, safest). Stretch: hedge vault
SOL that stays outside Phoenix with a smaller deposit (higher leverage; show the
liquidation price clearly).

## 7. Data and storage
- No custom database needed: state comes from chain + Phoenix API.
- Keeper event log: JSON file or Upstash Redis (free tier).
- Funding history: cached hourly from `/v1/funding/overview/SOL`.

## 8. Security model
- Funds: always in a Phoenix trader account whose authority is the vault PDA, or in
  the vault itself.
- Keeper key: can place and cancel orders only; compromise = bad trades, not theft.
  Mitigations: size caps in code, small fee balance, revocation by one proposal
  (`DelegateTrader` back to vault or a new key).
- Users see every proposal's decoded instructions before approving.

## 9. Environment gotchas
- Phoenix: mainnet only; pin Rise version (several releases on 30 Oct 2026).
- Squads v4 deploy fee 0.05 SOL; creating a 2-of-3 for the demo costs real SOL.
- Native SOL collateral rules: read the SDK page before writing deposit code.
- Public mainnet RPC rate-limits: use Helius (free month: message @bradyowen on
  Telegram with signup email) or OrbitFlare.
- Phantom may alter some transactions; test signing with Solflare too.
- Auto-conversion: realized hedge losses create USDC debt; keep a USDC buffer.

## 10. Demo script (≤ 3 minutes)
1. "This team has 1,000 SOL and burns $4,000 a month: 15½ months of runway."
2. Show a SOL drop (live or replayed): unhedged runway falls; hedged stays flat.
3. Live: approve one Squads proposal (2-of-3) → keeper opens the hedge on Phoenix.
4. Show the Phoenix account: authority = the vault; keeper can trade, not withdraw.
5. Show funding earned this week and the unwind path.

## 11. Out of scope (hackathon)
- Multi-asset treasuries (JUP, BONK, etc.).
- Tax reporting.
- Pooled vaults (deliberately: the pitch is "your multisig, your money").
