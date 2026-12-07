# Submission draft: Cairn

Paste-ready text for the hackathon form. Fill every `[TODO]` before submitting, and delete lines that end up untrue (see "Check before you submit").

---

**Project name:** Cairn

**Track:** Perps and Prediction Markets

**One-liner (≤ 100 characters):**
Keep your team's runway steady: hedge a Squads SOL treasury on Phoenix without the SOL leaving the multisig.

**Links**
- GitHub: https://github.com/Sam-Rytech/cairn
- Live demo: https://cairn-gamma-ten.vercel.app
- Demo video (≤ 3 min): [TODO]
- Technical walkthrough (≤ 5 min): [TODO]

---

## Description

Solana teams keep their treasury in SOL inside a Squads multisig but pay salaries in dollars. When SOL falls 20%, months of runway disappear without anyone spending anything. Today the choices are to sell the SOL or to hand it to a pooled protocol.

Cairn hedges the treasury where it already sits. The Squads vault becomes a Phoenix trader in its own right, since Phoenix allows a program address as trader authority. One multisig proposal does two things: it deposits SOL from the vault into the vault's own Phoenix account, and it gives *trading rights only* to the Cairn keeper (`DelegateTrader`). The keeper opens a short SOL perp the same size as the deposit, so the dollar value, and with it the runway, stays roughly flat. Phoenix doesn't let a position authority withdraw, so every withdrawal still needs the multisig.

The app shows runway as a calendar "trail" with a price slider to stress-test a fall in SOL. It also replays the last 7 days protected vs unprotected from Phoenix's hourly mark price and funding, and shows the live position:
- short P&L and funding APR
- a liquidation estimate
- a USDC debt meter
- keeper status

Every action is a Squads proposal the member signs in their own wallet: protect, approve, execute, stop, withdraw, and a USDC top-up to pay down debt. Before they sign, Cairn decodes each instruction into plain words and flags anything that isn't a standard Cairn step, such as a withdrawal to another wallet or trading rights given to an unknown key. Members choose the keeper's rule, "Always protect" or "Protect when paid", by signing a message. The keeper checks the signer against the multisig on-chain.

## How it uses Phoenix

- Trader registration for an off-curve Squads vault PDA, through `build-register-ixs` / `send-register-ixs`. The vault doesn't sign.
- Native SOL collateral deposits (ReallocTrader + transfer + SyncNative), signed by the vault inside a Squads vault transaction.
- `DelegateTrader` to hand trading rights to the keeper, and back to the vault to stop.
- Keeper market orders on SOL-PERP signed by the position authority only.
- Native SOL withdrawal and USDC deposits (Ember + DepositFunds) as multisig proposals.
- Live data: trader-state snapshots, mark price, hourly funding history, and the on-chain Trader account (position authority).

## Built during the hackathon

All code was written during the hackathon, starting 4 Dec 2026:
- a TypeScript library (Squads + Phoenix builders, hedge math, keeper rules, instruction decoder)
- the keeper service
- the Next.js app
- CLI scripts
- 67 unit tests

No prior codebase was reused.

## RPC / infrastructure

[TODO: if a Helius or OrbitFlare key is used for the demo, name it here. Otherwise: "Public Solana mainnet RPC."]

## Honest status

[TODO: rewrite once the mainnet run is done. Until then, this is accurate:]
Everything is built and checked against mainnet without moving funds: the vault-PDA registration simulates successfully, and every proposal fits in one transaction. The full protect → short → stop → withdraw cycle with real SOL is [TODO: "shown in the demo video with transaction links below" / "not yet run"]. Revoking the keeper by delegating back to the vault matches how undelegated Phoenix traders look on-chain, but [TODO: "was confirmed in tx …" / "is not yet confirmed"]. Not audited.

Mainnet transactions:
- Multisig created: https://solscan.io/tx/5H291cPk8PmLbj7ynVHSHhy39g8WVyZ7WWDac9PD58uK4EWGWPxkg9VfJhDuQFfGzgq1UndWdYhXnLTTnJKsoBFc
- Vault registered on Phoenix: https://solscan.io/tx/41o1rxmFe9TwLhTxiWanTS1xMd7srHiR4T1hZK1XCPgM4YkYxjMG5mtbRsJpbEESPF4JTjzxhrKX4Dxktj1LxJkZ
- Protect proposal created: https://solscan.io/tx/22i1hB8VZWJXg9dSoLMQsoec6ufw8STzUqRjaqRM2wEqUaqn3ENbH67JU9c59DqwdgdVhS7ZYTfxYi4jkFM4prvS
- Protect proposal approved: https://solscan.io/tx/2jwtz8KcbgxX5GhvWCMXDkojSB8jQiEEvm44ssyobxrkgnAbCAGNnar7M1o7zuHXzhXoozN3LwcLqJex4AREypPW
- Protect proposal executed (0.1 SOL deposited, keeper delegated): https://solscan.io/tx/61rUCawa6pH2hBQUSR57FuvfS6BBH9qNaUWFaCG6jqwu8tZau28ZHvE4u3mSb89SCjovrFrJyqrWYA9sVgsjidDy
- Keeper opens the short: https://solscan.io/tx/5MrLkN1AhA4JZbszFd7xNQQ3kMzBwfewdRisaLyyAYjDxZtnt3Ge34jdGC1o4BxjpZkXgd9bHWCLqddRMB2byGNi
- Keeper withdraw attempt rejected (7 Dec, mainnet): the live keeper key signed a WithdrawNativeSol of 0.01 SOL from the vault's Phoenix account to itself. Phoenix answered `IncorrectAuthority` ("Incorrect authority provided"), so the RPC refused it at preflight and no transaction landed. Rerun with `pnpm keeper:withdraw-attempt`.

---

## Check before you submit

- [ ] Every `[TODO]` above is filled or deleted
- [ ] GitHub repo is public and README renders; `keys/` and `.env` are NOT in it
- [ ] Live URL opens in a private browser window and shows the example treasury
- [ ] Live app has `KEEPER_PUBKEY`, `RPC_URL` and `KEEPER_URL` set, and the keeper's `/health` answers
- [ ] Video plays without signing in, ≤ 3 min, shows a real mainnet transaction (gate G3)
- [ ] Transaction links open on Solscan
