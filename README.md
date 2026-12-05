# Cairn

**Keep your team's runway steady.** Cairn hedges a SOL treasury held in a Squads multisig with a short SOL perp on Phoenix. The SOL never leaves an account the multisig controls.

Solana Foundation hackathon · Perps and Prediction Markets track · Solana mainnet

---

## The problem

A team keeps its treasury in SOL inside a Squads multisig and pays salaries in dollars. When SOL falls, months of runway disappear without anyone spending anything. Today the choices are:

- sell the SOL, giving up the upside, or
- hand it to a pooled protocol and take on its custody and contract risk.

## How Cairn works

1. **The vault becomes a Phoenix trader.** Phoenix lets a trader's owner be a program address, which is what a Squads vault is. Registration is paid by any wallet, and the vault doesn't sign.
2. **One proposal turns protection on.** It deposits SOL from the vault into the vault's own Phoenix account as collateral. It also gives *trading rights only* to the Cairn keeper key (Phoenix `DelegateTrader`). Members approve it with their usual threshold.
3. **The keeper opens a short SOL perp** the same size as the deposit. If SOL falls, the short gains; if it rises, the short loses and the collateral gains. The dollar value, and with it the runway, stays roughly flat.
4. **Withdrawals always need the multisig.** Phoenix doesn't let a position authority sign a withdrawal, so the keeper can't move funds.
5. **Stopping is two proposals.** The first takes trading rights back and buys back the short. The second withdraws the SOL to the vault.

```
Squads multisig ──(proposal: deposit + DelegateTrader)──▶ Vault PDA = Phoenix trader authority
                                                            │  SOL collateral, short SOL-PERP
Cairn keeper key ── place/cancel orders only ──────────────┘  (cannot withdraw)
```

## What's in the app

- **Runway as a trail.** Months of runway protected vs unprotected, with a price slider to stress-test a fall in SOL.
- **Last 7 days, replayed.** The same SOL held protected vs not, from Phoenix's hourly mark price and funding.
- **Live position.** Short size, entry price, short P&L and funding APR. Also a liquidation estimate, Phoenix's risk state, and a **USDC debt meter** (Cairn alerts at 35%; Phoenix starts selling SOL collateral at 50%).
- **Keeper status and rule.** Running/behind/unreachable, last action, and the rule: *Always protect* or *Protect when paid*. Protect when paid steps aside when holding the short costs more than 10% a year, and comes back below 5%. Any member changes the rule by signing a message in their wallet. The keeper checks the signature against the multisig's members on-chain, and no funds move.
- **Every action is a wallet-signed proposal.** Protect, approve, execute, stop, withdraw, and a USDC top-up to pay down debt. Before signing, members see each instruction **in plain words**. Anything that isn't a standard Cairn step is flagged, such as a withdrawal to another wallet or trading rights given to an unknown key.
- **Outages degrade gently.** If Solana RPC or Phoenix's API stops answering, the page keeps the last good numbers, clearly marked as not live, and names which service is down. A wallet without enough SOL is told before it signs.

## What was built during the hackathon

Everything in this repository was written during the hackathon, starting 4 Dec 2026:

| Part | Where | What it does |
|---|---|---|
| Library | `lib/` | Squads proposal building and sizing, Phoenix instruction builders (register, native SOL deposit, delegate, market orders, native SOL withdraw, USDC deposit). Also the trader-account decoder, hedge math, keeper decision rules, the plain-words instruction decoder, rule-change signatures and error classification |
| Keeper | `keeper/` | Ticks every 60 s: reads position and funding, decides, sends or simulates an order. Serves `GET /health`, `GET /events` and `POST /rule`. Optional alert webhook (Discord/Slack style) |
| App | `app/` | Next.js. Reads live data, builds unsigned transactions for the member's wallet and relays signed ones. Never holds a member key |
| Scripts | `scripts/` | Create the multisig, register the vault, propose/approve/execute from the CLI, and offline probes for transaction sizes and Phoenix account layouts |

Tests: `pnpm test`, 67 unit tests. They cover hedge math, keeper rules (including step-aside hysteresis and stand-down), instruction decoding against the real Phoenix account layouts, rule-signature checks and error handling.

## Status: proven vs not yet

Proven against mainnet, with no funds moved:

- Phoenix accepts a Squads vault PDA as trader authority. The full registration transaction simulates successfully, and the vault doesn't sign.
- Deposit + delegate fits in one Squads proposal (725 B of 1232 B). Stop (773 B), withdraw (683 B) and USDC top-up (1009 B) each fit too.
- Keeper orders are signed by the keeper only. The vault never signs them.
- The on-chain trader decoder matches real Phoenix traders, both the account address derivation and the position authority (`pnpm probe:trader`).
- The app reads real multisigs, balances, prices and funding live.

Not yet proven:

- A real signed protect → short → unwind cycle on mainnet. This needs about 0.15 SOL, and is the hackathon's G1/G2 gate.
- That `DelegateTrader` back to the vault revokes the keeper. Phoenix has no separate revoke instruction. Undelegated traders on mainnet have position authority equal to their owner, which suggests it works, but the first real unwind will tell. If Phoenix refuses, the whole stop proposal fails and nothing changes.
- The sign convention of Phoenix's position size, the real maintenance-margin rate (a 2% placeholder is used for the liquidation estimate), and the exact USDC-debt formula Phoenix uses.

## Disclosures

- **Not audited. Real money on mainnet.** Phoenix has no public devnet, so everything runs on mainnet. Use small amounts.
- **The keeper is one key run by whoever deploys Cairn.** It can't withdraw, but if compromised it could place bad trades with the vault's collateral until members take rights back (one proposal). Order size is capped in code to the protected SOL; the cap is not enforced on-chain. An on-chain guard program was planned as a stretch goal and isn't built.
- **A hedge isn't free.** Funding can cost the short money, trading has fees and slippage, and if the short loses, its losses become USDC debt. If that debt passes half the SOL collateral's value, Phoenix sells SOL. Cairn alerts at 35% and offers a USDC top-up proposal, but members have to act.
- **Rule changes need one member, not the threshold.** The rule only decides whether the short stays open while funding is expensive; it can't move funds. Every change is logged with the signer.
- **The app server builds transactions but never signs for members.** Members review the decoded summary, or check the proposal in the Squads app, before signing.

## Run it

Requirements: Node 22, pnpm 11.

```bash
pnpm install
cp .env.example .env          # set RPC_URL (Helius or similar), keys, MULTISIG_PDA
pnpm keys:new                 # local member + keeper keypairs in keys/ (git-ignored)
pnpm test                     # unit tests
pnpm --filter @cairn/app dev  # app on http://localhost:3000
pnpm keeper:loop              # keeper; simulates unless KEEPER_LIVE=1
```

On-chain setup from the CLI (dry run unless `--yes`):

```bash
pnpm multisig:create --yes
pnpm vault:register --yes
pnpm propose:protect --sol 0.1 --yes
pnpm approve:execute --index 1 --yes
pnpm keeper:tick --yes
```

Offline checks: `pnpm probe:u1`, `pnpm probe:unwind`, `pnpm probe:trader`.

### Environment

| Variable | Used by | Meaning |
|---|---|---|
| `RPC_URL` | all | Solana mainnet RPC |
| `MULTISIG_PDA` | keeper, scripts | The Squads multisig to protect |
| `KEEPER_KEYPAIR` | keeper | Path to the keeper key (trading rights only) |
| `KEEPER_LIVE` | keeper | `1` to send real orders; otherwise simulate |
| `KEEPER_FUNDING_RULE` | keeper | Starting rule, `always` or `whenPaid` (members can change it later) |
| `KEEPER_ALERT_WEBHOOK` | keeper | Optional Discord/Slack webhook for alerts |
| `KEEPER_PUBKEY` | app | Keeper public key used in protect proposals. Required in production (in development it's read from `keys/keeper.json`) |
| `KEEPER_URL` | app | Where the keeper service runs (for status and rule changes) |
| `DEMO_MULTISIG` | app | Optional multisig shown when none is entered |

Behind a TLS-intercepting antivirus (such as Avast) on Windows, Node needs `NODE_EXTRA_CA_CERTS` pointing at the antivirus root certificate.

## Built with

Squads v4 (`@sqds/multisig` 2.1.4) · Phoenix perps (`@ellipsis-labs/rise` 0.13.0) · `@solana/web3.js` 1.99 · Next.js 16 · Solana wallet adapter.
