# Cairn video scripts

Two videos for the submission form:
- **Demo** (2:45, under the 3-minute limit): what Cairn does and proof it runs on mainnet.
- **Technical walkthrough** (4:40, under 5 minutes): how it's built and why it's safe.

Each script has a timing, what's on screen, and what to say. The spoken lines run at about 140 words a minute. Read them as written, or put them in your own words; the facts in them are all checked.

## Before you record

- Open these tabs, in this order:
  1. https://cairn-gamma-ten.vercel.app (let the intro play once, then reload so the cube is cached)
  2. https://cairn-gamma-ten.vercel.app/app?multisig=9AgaeVEBBcrNo3RCtpRHbFaYVGFWmRRCkfPNjMRmZJvf
  3. Protect executed: https://solscan.io/tx/61rUCawa6pH2hBQUSR57FuvfS6BBH9qNaUWFaCG6jqwu8tZau28ZHvE4u3mSb89SCjovrFrJyqrWYA9sVgsjidDy
  4. Keeper opens the short: https://solscan.io/tx/5MrLkN1AhA4JZbszFd7xNQQ3kMzBwfewdRisaLyyAYjDxZtnt3Ge34jdGC1o4BxjpZkXgd9bHWCLqddRMB2byGNi
  5. (Walkthrough only) the GitHub repo and VS Code with the files listed below
- Use a 1440×900 or 1920×1080 browser window, at 100% zoom.
- Turn off notifications. Close wallet pop-ups.
- Don't show `keys/`, `.env` or the Render and Vercel dashboards on screen.
- Upload to YouTube as **Unlisted** (or Loom), then open the link in a private window to check that it plays without signing in.

---

## Video 1: Demo (2:45)

| Time | On screen | Say |
|---|---|---|
| 0:00–0:20 | Landing page: CAIRN drops in, the circle opens on the glass cube and "Your runway, held." | "Solana teams hold their treasury in SOL, inside a Squads multisig, but they pay people in dollars. When SOL drops by half, so does their runway, even though nobody spent a thing. Cairn fixes that without the SOL ever leaving the multisig." |
| 0:20–0:45 | Scroll slowly through the crash chart. Stop on step 04 so the gap is filled. | "Here's a fifty percent fall. The dashed line is a plain SOL treasury: about fourteen months of runway becomes about seven. *(Read the actual numbers off the readout; they follow today's SOL price.)* The solid line is the same treasury with Cairn. It holds, because Cairn keeps a short SOL perpetual on Phoenix the same size as the SOL you protect. What the SOL loses, the short gains." |
| 0:45–1:05 | Keep scrolling: cards 05 and 06 as the line draws through them, then card 07. | "Setting up is one proposal in your own multisig. It deposits SOL into the vault's own Phoenix account and gives the Cairn keeper trading rights only. The keeper can open and close the short. It can't withdraw, and that's enforced by Phoenix, not by a promise from us." |
| 1:05–1:35 | Switch to the `/app?multisig=9Agae…` tab. Point at the runway number and the trail, then drag the "If SOL trades at" slider down. | "This is a real two-of-two Squads multisig on mainnet, protecting a tenth of a SOL. Here's its runway as a date. Drag the price down and you can see what a crash would do, protected and unprotected, side by side." |
| 1:35–1:55 | Scroll to the hedge panel: the short on Phoenix, liquidation price, funding to shorts, keeper status. | "This is the live position, read straight from Phoenix: the short, its gain or loss, the liquidation price, and what funding pays shorts right now. The keeper checks every sixty seconds and keeps the short matched to the protected SOL." |
| 1:55–2:15 | Scroll to "Manage protection". Click "Protection is on. All 4 setup steps done" to open the setup steps (deposit and delegate; members approve and execute), then show "Stop protection" and "Withdraw SOL to the vault" below. | "Everything is a Squads proposal your members sign in their own wallets: protect, stop, withdraw, top up. Before anyone signs, Cairn spells out every instruction in plain words, and flags anything that isn't a standard Cairn step." |
| 2:15–2:35 | Solscan tab 3 (protect executed), then tab 4 (keeper opens the short). | "And it's running. Here the multisig executes the protect proposal: point one SOL into Phoenix, keeper delegated. And here the keeper opens the matching short on SOL-PERP, signed by its own key." |
| 2:35–2:45 | Back to the landing page, on "Your runway, held." | "We also had the keeper key try to withdraw from the vault's Phoenix account. Phoenix refused it. Cairn: your runway, held." |

---

## Video 2: Technical walkthrough (4:40)

Have these open in VS Code: `README.md` (the diagram), `lib/src/phoenixIxs.ts`, `lib/src/protectFlow.ts`, `lib/src/keeperLogic.ts`, `lib/src/keeperGuard.ts`, `keeper/src/tickCore.ts`, `scripts/04-keeper-withdraw-attempt.ts`, and a terminal in the repo root.

| Time | On screen | Say |
|---|---|---|
| 0:00–0:25 | README, the diagram at the top | "Cairn is three parts. A TypeScript library builds every Squads and Phoenix instruction. A keeper service holds the hedge. A Next.js app shows the treasury and builds the proposals members sign. There's no custom on-chain program: all of Cairn's safety comes from how Squads and Phoenix already work." |
| 0:25–1:05 | `phoenixIxs.ts`: `buildNativeSolDepositIxs`, then `buildDelegateTraderIx` | "The key idea: Phoenix accepts a program address as a trader. So the Squads vault, which is a PDA, becomes the Phoenix trader itself, and its collateral never sits anywhere else. Registration goes through Phoenix's register flow without the vault signing. The deposit is native SOL into the vault's own account. Then `DelegateTrader` hands position authority to the keeper. Position authority can place and cancel orders. It can't withdraw." |
| 1:05–1:40 | `protectFlow.ts`: `buildProtectProposal`, then `describeInstructions` | "The protect proposal wraps deposit plus delegate in one Squads vault transaction: 725 bytes of the 1232 limit. Stop, withdraw and the USDC top-up each fit in one transaction too. `describeInstructions` decodes every instruction back into plain words before anyone signs, and flags a withdrawal to another wallet, or trading rights given to an unknown key." |
| 1:40–2:20 | `keeperLogic.ts`: the rule config, then the hysteresis comment | "The keeper reads the vault's Phoenix account every minute and sizes the short to the protected SOL. Members pick its rule by signing a message: 'Always protect', or 'Protect when paid'. That one steps aside when funding to shorts drops below minus ten percent a year, and only comes back above minus five, so it doesn't flap. The keeper checks each rule signature against the multisig's members on-chain, rejects old or replayed ones, and logs who signed." |
| 2:20–3:10 | `keeperGuard.ts`, the top comment and `DEFAULT_GUARD_LIMITS` | "An honest moment. On the seventh, when the keeper first went live, it read the wrong field for its position size, saw zero every tick, and shorted four times in five minutes. We stopped it, fixed the field, made it refuse to trade if the size is unreadable, and bought the extra back. Total cost was about four cents. Then we added this guard: after every order, the position has to visibly move within five minutes, and there's a cap of four orders an hour. Break either, and trading halts until a person restarts it." |
| 3:10–3:50 | `scripts/04-keeper-withdraw-attempt.ts`, then the terminal: `pnpm keeper:withdraw-attempt` | "Here's the safety claim, tested. This script builds a withdrawal, for the live keeper key, of a hundredth of a SOL from the vault's Phoenix account to the keeper itself, and simulates it on mainnet. Phoenix rejects it: wrong authority. On the seventh we sent it for real too, and it was refused before it could land. Withdrawals need the multisig." *(Run it without `--yes`: then it only simulates and sends nothing. If it's slow on camera, cut the wait in editing.)* |
| 3:50–4:20 | Terminal: `pnpm test`, wait for "81 passed" | "There are 81 unit tests. They cover the hedge maths, the keeper rules and hysteresis, decoding instructions against Phoenix's real account layouts, rule signatures, the order guard, and error handling." |
| 4:20–4:40 | Live `/app` page | "Everything you've seen runs on Solana mainnet today. It isn't audited, and the keeper is one key run by Cairn, so the order cap is enforced in code, not on-chain. An on-chain guard program is the next step. Thanks for watching." |

---

## Checklist after recording

- [ ] Demo is under 3:00, walkthrough under 5:00
- [ ] Both links play in a private window without signing in
- [ ] At least one Solscan mainnet transaction is visible in the demo
- [ ] No keys, `.env` files or hosting dashboards appear on screen
- [ ] Paste both links into step 2 of the form (the two "YouTube, Loom, etc." fields)
