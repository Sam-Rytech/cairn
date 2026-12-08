# Submission: Cairn

Paste-ready text for the hackathon form, step by step. Everything is filled in, video links included. The description is kept under the form's 5,000-character limit; the "Check before you submit" list at the end covers the rest.

---

## Step 1: Project info

**Project name**

Cairn

**One-liner** (form limit 280 characters)

Keep your team's runway steady. Cairn hedges a Squads multisig's SOL treasury with a short SOL perp on Phoenix, and the SOL never leaves an account the multisig controls. The keeper can trade but can't withdraw, and that limit is enforced by Phoenix itself.

**Description** (form limit 5,000 characters; paste everything between the lines)

---

### The problem
Solana teams keep their treasury in SOL inside a Squads multisig, but pay salaries in dollars. When SOL halves, so does their runway, even though nobody spent anything. Today the options are to sell the SOL or hand it to a pooled protocol. Squads alone secures over $10B for Solana teams.

### What Cairn does
Cairn hedges the treasury where it already sits.

- **The vault is the trader.** Phoenix accepts a program address as a trader, so the Squads vault PDA becomes a Phoenix trader in its own right. Registration doesn't need the vault to sign.
- **One proposal turns it on.** It deposits SOL from the vault into the vault's own Phoenix account and gives the Cairn keeper *trading rights only* (`DelegateTrader`). Members approve it with their usual threshold.
- **The keeper holds the hedge.** It keeps a short SOL perp the same size as the protected SOL, so the dollar value, and the runway, stays roughly flat.
- **The keeper can't withdraw.** Phoenix doesn't let a position authority withdraw. Every withdrawal needs the multisig.

### The app
- **Runway as a date.** A price slider shows a crash, protected and unprotected, side by side. The last 7 days are replayed from Phoenix's hourly mark price and funding.
- **The live position.** Short size, entry price, gain or loss, liquidation price, funding to shorts, Phoenix's risk state, a USDC debt meter and keeper status.
- **Every action is a Squads proposal** members sign in their own wallets: protect, stop, withdraw, and a USDC top-up. Before anyone signs, Cairn decodes each instruction into plain words and flags anything that isn't a standard Cairn step, such as a withdrawal to another wallet.
- **Keeper rule.** "Always protect", or "Protect when paid", which steps aside when funding to shorts falls below −10% a year and returns above −5%. Members change it by signing a message, checked against the multisig on-chain.

### Business model
The keeper's orders are Phoenix market orders, so Cairn can earn a builder fee on each one through Phoenix's Flight builder codes, paid by the protected treasury. The app, decoder and keeper rule stay free.

### Running on mainnet
A real 2-of-2 Squads multisig protects 0.1 SOL right now, and the keeper holds the matching 0.1 SOL short:
- [Protect proposal executed](https://solscan.io/tx/61rUCawa6pH2hBQUSR57FuvfS6BBH9qNaUWFaCG6jqwu8tZau28ZHvE4u3mSb89SCjovrFrJyqrWYA9sVgsjidDy) (0.1 SOL deposited, keeper delegated)
- [Keeper opens the short](https://solscan.io/tx/5MrLkN1AhA4JZbszFd7xNQQ3kMzBwfewdRisaLyyAYjDxZtnt3Ge34jdGC1o4BxjpZkXgd9bHWCLqddRMB2byGNi)
- [Live treasury view](https://cairnsol.vercel.app/app?multisig=9AgaeVEBBcrNo3RCtpRHbFaYVGFWmRRCkfPNjMRmZJvf)
- **Withdraw test:** we had the live keeper key sign a 0.01 SOL withdrawal from the vault's Phoenix account to itself. Phoenix rejected it (`IncorrectAuthority`) and nothing landed.

### Caught and fixed on day one
When the keeper first went live on 7 Dec, it read the wrong field for its position size and saw zero every tick, so it shorted four times in five minutes. We stopped it, fixed the field, made it refuse to trade when the size is unreadable, and bought the extra back, for about $0.04 in fees. We then added an order guard: after each order the position must visibly move within 5 minutes, and orders are capped at 4 an hour. Otherwise trading halts until a person restarts the keeper.

### How it uses Phoenix
- Trader registration for an off-curve vault PDA
- Native SOL collateral deposits, signed by the vault inside a Squads vault transaction
- `DelegateTrader` to hand trading rights to the keeper, and back to the vault to stop
- Keeper market orders on SOL-PERP, signed by the position authority only
- Native SOL withdrawal and USDC deposits as multisig proposals
- Live trader state, mark price, funding history and the on-chain trader account

Each proposal fits in one transaction: protect 725 B, stop 773 B, withdraw 683 B, top-up 1009 B (limit 1232 B).

### Built during the hackathon
All of it was written from 4 Dec 2026:
- a TypeScript library (Squads and Phoenix builders, hedge maths, keeper rules, instruction decoder, order guard)
- the keeper service
- the Next.js app
- CLI scripts
- 81 unit tests

It runs on the public Solana mainnet RPC.

### Security and what's next
- **Live on mainnet:** a real 2-of-2 multisig is protected, and the keeper holds the matching short.
- **Custody never moves.** Phoenix itself stops the keeper from withdrawing (tested with the live key), and every withdrawal needs the members' signatures.
- **Guard rails on the keeper:** order size capped to the protected SOL, at most 4 orders an hour, and an automatic halt if an order doesn't show up on Phoenix.
- **Stop and withdraw** are built, decoded in plain words and fit in one transaction each, ready for the first team that turns protection off.
- **Next:** an on-chain guard program so Solana itself enforces the keeper's limits, then an audit before larger treasuries.

---

## Step 2: Links

- **GitHub:** https://github.com/Sam-Rytech/cairn
- **Live demo:** https://cairnsol.vercel.app
- **Demo video** (≤ 3 min): https://youtu.be/uUYOpiW47-Q
- **Technical walkthrough** (≤ 5 min): https://youtu.be/Y0l1-tA63mE

## Step 3: Team & contact

Tick "Use my email". Solo, so no team members to invite.

## Step 4: Bounty tracks

Select none:
- **Best use of the pm-AMM (Spark/PREDICT):** needs the pm-AMM built into the product, and Cairn doesn't use it.
- **OrbitFlare and Helius:** free RPC offers with nothing to judge. Cairn runs on the public Solana RPC, so neither applies.

---

## All mainnet transactions

- Multisig created: https://solscan.io/tx/5H291cPk8PmLbj7ynVHSHhy39g8WVyZ7WWDac9PD58uK4EWGWPxkg9VfJhDuQFfGzgq1UndWdYhXnLTTnJKsoBFc
- Vault funded (0.11 SOL): https://solscan.io/tx/4cVLGcAPSMLqXpmjfi2LBcSDDWoP9v2zYr7EUoPcGeeqVEZzg8nj5bWY3R8yETXCgEWe4Xsc3hHdZVv7knBdP9Ai
- Vault registered on Phoenix: https://solscan.io/tx/41o1rxmFe9TwLhTxiWanTS1xMd7srHiR4T1hZK1XCPgM4YkYxjMG5mtbRsJpbEESPF4JTjzxhrKX4Dxktj1LxJkZ
- Protect proposal created: https://solscan.io/tx/22i1hB8VZWJXg9dSoLMQsoec6ufw8STzUqRjaqRM2wEqUaqn3ENbH67JU9c59DqwdgdVhS7ZYTfxYi4jkFM4prvS
- Protect proposal approved: https://solscan.io/tx/2jwtz8KcbgxX5GhvWCMXDkojSB8jQiEEvm44ssyobxrkgnAbCAGNnar7M1o7zuHXzhXoozN3LwcLqJex4AREypPW
- Protect proposal executed: https://solscan.io/tx/61rUCawa6pH2hBQUSR57FuvfS6BBH9qNaUWFaCG6jqwu8tZau28ZHvE4u3mSb89SCjovrFrJyqrWYA9sVgsjidDy
- Keeper funded (0.006 SOL): https://solscan.io/tx/5PumQ9LSnzFAMz5hYtqCxgGu7RHCSyAHCRWbbgfqqoMFC1ZcbfNkvcBsfbPehNT1F8ha9yjZb2UsyJuptYdiquuT
- Keeper opens the short: https://solscan.io/tx/5MrLkN1AhA4JZbszFd7xNQQ3kMzBwfewdRisaLyyAYjDxZtnt3Ge34jdGC1o4BxjpZkXgd9bHWCLqddRMB2byGNi
- Buy-back after the 7 Dec incident (short back to 0.1 SOL): https://solscan.io/tx/2KbQLEBVBXKEHnB9wtseL39HuPDmCZM8155GXPzxKuUjDEh5pCrgMVwrzfLAZQ3MbvaKP5PhEyjvXDi5Q1A8EBgz
- Keeper withdraw attempt (7 Dec): rejected by Phoenix with `IncorrectAuthority` at preflight, so no transaction landed. Rerun with `pnpm keeper:withdraw-attempt` (simulates; `--yes` sends).

## Check before you submit

- [x] Both video links filled in step 2 (both answer publicly on YouTube; still worth one play in a private window)
- [x] Demo video shows mainnet transactions (on Solana Explorer: the protect proposal executing and the keeper's short)
- [ ] The live URL opens in a private window; `/app?multisig=9Agae…` shows the live position
- [x] The keeper's `/health` answers with `live: true` and `halted: null`
- [x] `keys/` and `.env` are not in the repo
- [ ] Every Solscan link above opens
- [ ] Press "Save Draft" after each step, then "Submit Project" on step 5
