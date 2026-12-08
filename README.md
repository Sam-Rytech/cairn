# Cairn

**Keep your team's runway steady.** Cairn hedges a SOL treasury held in a Squads multisig with a short SOL perp on Phoenix. The SOL never leaves an account the multisig controls.

Solana Foundation hackathon · Perps and Prediction Markets track · Solana mainnet

**Live:** https://cairnsol.vercel.app ([example treasury](https://cairnsol.vercel.app/app?multisig=9AgaeVEBBcrNo3RCtpRHbFaYVGFWmRRCkfPNjMRmZJvf), a real 2-of-2 multisig protecting 0.1 SOL with a live 0.1 SOL short) · **Keeper:** https://cairn-keeper.onrender.com/health

**Videos:** [Demo (1:52)](https://youtu.be/uUYOpiW47-Q) · [Technical walkthrough (2:42)](https://youtu.be/Y0l1-tA63mE)

---

## The problem

A team keeps its treasury in SOL inside a Squads multisig and pays salaries in dollars. When SOL falls, months of runway disappear without anyone spending anything. Today the choices are:

- sell the SOL, giving up the upside, or
- hand it to a pooled protocol and take on its custody and contract risk.

The market is the treasuries already sitting in multisigs: Squads alone secures over $10B for Solana teams ([Squads docs](https://docs.squads.so/main/llms-full.txt)).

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

The landing page is at `/`. The treasury dashboard is at `/app`, and it loads the wallet adapter only on that route. `/legal/terms`, `/legal/privacy` and `/legal/cookies` say what is logged and where. Cairn sets no cookies. `GET /api/market` serves the SOL mark price and funding, cached at the edge for 30 s.

- **Runway as a trail.** Months of runway protected vs unprotected, with a price slider to stress-test a fall in SOL.
- **Last 7 days, replayed.** The same SOL held protected vs not, from Phoenix's hourly mark price and funding.
- **Live position.** Short size, entry price, short P&L and funding APR. Also a liquidation estimate, Phoenix's risk state, and a **USDC debt meter** (Cairn alerts at 35%; Phoenix starts selling SOL collateral at 50%).
- **Keeper status and rule.** Running/behind/unreachable, last action, and the rule: *Always protect* or *Protect when paid*. Protect when paid steps aside when holding the short costs more than 10% a year, and comes back below 5%. Any member changes the rule by signing a message in their wallet. The keeper checks the signature against the multisig's members on-chain, and no funds move.
- **Every action is a wallet-signed proposal.** Protect, approve, execute, stop, withdraw, and a USDC top-up to pay down debt. Before signing, members see each instruction **in plain words**. Anything that isn't a standard Cairn step is flagged, such as a withdrawal to another wallet or trading rights given to an unknown key.
- **Outages degrade gently.** If Solana RPC or Phoenix's API stops answering, the page keeps the last good numbers, clearly marked as not live, and names which service is down. A wallet without enough SOL is told before it signs.

## Business model

The keeper's orders are Phoenix market orders, and Phoenix's Flight builder codes let the app that sends a taking order add its own fee on top. Cairn would earn that builder fee on each keeper order, paid by the protected treasury. Revenue then grows with the SOL under protection and how often the hedge is rebalanced. The app, the instruction decoder and the keeper rule stay free. Not switched on yet: today's keeper orders carry no builder fee.

## What was built during the hackathon

Everything in this repository was written during the hackathon, starting 4 Dec 2026:

| Part | Where | What it does |
|---|---|---|
| Library | `lib/` | Squads proposal building and sizing, Phoenix instruction builders (register, native SOL deposit, delegate, market orders, native SOL withdraw, USDC deposit). Also the trader-account decoder, hedge math, keeper decision rules, the plain-words instruction decoder, rule-change signatures and error classification |
| Keeper | `keeper/` | Ticks every 60 s: reads position and funding, decides, sends or simulates an order. Serves `GET /health`, `GET /events` and `POST /rule`. Optional alert webhook (Discord/Slack style) |
| App | `app/` | Next.js. Reads live data, builds unsigned transactions for the member's wallet and relays signed ones. Never holds a member key |
| Scripts | `scripts/` | Create the multisig, register the vault, propose/approve/execute from the CLI, and offline probes for transaction sizes and Phoenix account layouts |

Tests: `pnpm test`, 81 unit tests. They cover hedge math, keeper rules (including step-aside hysteresis and stand-down), the keeper order guard, instruction decoding against the real Phoenix account layouts, rule-signature checks and error handling.

## Proven on mainnet

Done with real funds (links in [SUBMISSION.md](SUBMISSION.md)):

- A 2-of-2 Squads multisig was created, its vault registered as a Phoenix trader, and a protect proposal approved and executed: 0.1 SOL was deposited and the keeper was delegated.
- The live keeper opened and holds a 0.1 SOL short. Phoenix shows the keeper as position authority.
- **The keeper can't withdraw.** A 0.01 SOL withdrawal signed by the live keeper key was rejected by Phoenix (`IncorrectAuthority`). Rerun it with `pnpm keeper:withdraw-attempt`, which only simulates unless you pass `--yes`.
- Position sign convention: a short is negative lots (−10 lots = 0.1 SOL).

Proven against mainnet without moving funds:

- Every proposal fits in one transaction: protect 725 B, stop 773 B, withdraw 683 B, USDC top-up 1009 B (the limit is 1232 B).
- The on-chain trader decoder matches real Phoenix traders (`pnpm probe:trader`).

Next on mainnet:

- **Stop and withdraw**, built, decoded and size-checked, run the first time a team turns protection off. Phoenix has no separate revoke, so stopping delegates trading back to the vault, the same state every undelegated trader on mainnet is in. A stop proposal is all-or-nothing: if any step fails, nothing changes.
- **Phoenix's own margin numbers.** The liquidation estimate uses a conservative 2% maintenance rate today; reading Phoenix's exact rate and USDC-debt formula is the next step.

### Caught and fixed: 7 Dec 2026

When the keeper first went live, it read the wrong field for its position size. It saw zero on every tick and shorted four times in five minutes. We stopped it, fixed the field, made it refuse to trade when the size can't be read, and bought the extra back (`2KbQLEBV…`). It cost about $0.04 in fees.

The keeper now has an order guard. After every order the position must visibly move within 5 minutes, and orders are capped at 4 an hour. If either check fails, the keeper halts trading until a person restarts it. `/health` reports `halted`.

## Security model

- **Built and proven on mainnet.** Phoenix has no public devnet, so Cairn runs on mainnet from day one. It hasn't had a security audit yet, which comes before larger treasuries.
- **The keeper trades; it never holds funds.** Phoenix rejects any withdrawal it signs. Its order size is capped to the protected SOL, it sends at most 4 orders an hour, and it halts itself if an order doesn't show up. Members can take its rights back with one proposal at any time. Next step: an on-chain guard program, so Solana itself enforces these limits rather than the keeper's code.
- **A hedge isn't free.** Funding can cost the short money, trading has fees and slippage, and if the short loses, its losses become USDC debt. If that debt passes half the SOL collateral's value, Phoenix sells SOL. Cairn alerts at 35% and offers a USDC top-up proposal, but members have to act.
- **Rule changes need one member, not the threshold.** The rule only decides whether the short stays open while funding is expensive; it can't move funds. Every change is logged with the signer.
- **The app server builds transactions but never signs for members.** Members review the decoded summary, or check the proposal in the Squads app, before signing.

## Run it

Requirements: Node 22, pnpm 11.

```bash
pnpm install
cp .env.example .env          # set RPC_URL (the public mainnet RPC works), keys, MULTISIG_PDA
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
