// Every word on the landing page. The crash is an illustration, not past performance.
export const EXAMPLE = { sol: 10_000, spendPerMonth: 40_000 } as const;

export const content = {
  nav: { how: "How it works", safety: "What the keeper can do", safetyShort: "Safety", open: "Open a treasury" },
  hero: {
    // Drawn into WebGL so the glass can refract it; the page also has these words as a hidden <h1>.
    lines: ["Your", "runway,", "held."],
    taglineA: "Let SOL fall.",
    taglineB: "Keep paying",
    taglineStrong: "your team.",
    primary: "Open a treasury",
  },
  crash: {
    eyebrow: "Illustration · SOL falls 50% over nine weeks",
    unprotected: "Plain SOL",
    protected: "With Cairn",
    gapLabel: "Runway Cairn kept",
    footnote: "An illustration of a 50% fall, priced from today's SOL. Not past performance. Funding and fees move the protected line a little.",
    // {months} and {half} are filled in from today's SOL price.
    steps: [
      { tag: "01 · The treasury", title: "10,000 SOL. $40,000 a month.", body: "A team keeps its treasury in SOL and pays people in dollars. At today's price that's {months} months of runway." },
      { tag: "02 · The price", title: "When SOL falls, the runway shrinks.", body: "Halve the price and the plain treasury can pay for half as many months. Nothing about the team changed. The date they run out did." },
      { tag: "03 · The hedge", title: "A short that gains what the SOL loses.", body: "Cairn's keeper holds a SOL short on Phoenix the same size as the protected SOL, so the treasury's dollar value stays where it was." },
      { tag: "04 · The result", title: "Same crash. The date doesn't move.", body: "Plain SOL ends at {half} months. With Cairn it's still {months}. Funding and fees nudge that a little either way." },
    ],
  },
  path: {
    cards: [
      {
        n: "05.", tag: "Set up", title: "Register the vault, then propose.",
        body: "Your Squads vault gets its own Phoenix account. Then one proposal deposits SOL into it and lets the Cairn keeper trade it. Cairn spells out every instruction in plain words before anyone signs.",
        stats: [["Registration", "≈0.028 SOL"], ["Proposals to start", "1"]],
      },
      {
        n: "06.", tag: "Approve", title: "Your members approve. The keeper shorts.",
        body: "Your usual threshold applies; approve in Cairn or in the Squads app. Within a minute the keeper opens a short the same size as the deposit and keeps it matched.",
        stats: [["Threshold", "Yours"], ["Keeper checks", "Every 60 s"]],
        note: "Stopping is two more proposals: take trading rights back and close the short, then withdraw the SOL to the vault.",
      },
      {
        n: "07.", tag: "Safety", title: "It can trade. It can't take.",
        can: ["Open, size and close the SOL short", "Cancel its own orders"],
        cannot: ["Withdraw SOL or USDC, to anyone", "Touch anything in your Squads vault", "Trade after your multisig takes rights back"],
        note: "Not audited. The keeper is one key run by Cairn. Its order size is capped in code, and it stops itself if an order doesn't show up on Phoenix.",
      },
      {
        n: "08.", tag: "On mainnet", title: "Running on a real multisig now.",
        body: "A 2-of-2 Squads multisig on Solana mainnet protects 0.1 SOL with Cairn. Every step is on-chain.",
        links: [
          { label: "Multisig gives the keeper trading rights", href: "https://solscan.io/tx/61rUCawa6pH2hBQUSR57FuvfS6BBH9qNaUWFaCG6jqwu8tZau28ZHvE4u3mSb89SCjovrFrJyqrWYA9sVgsjidDy" },
          { label: "Keeper opens the short", href: "https://solscan.io/tx/5MrLkN1AhA4JZbszFd7xNQQ3kMzBwfewdRisaLyyAYjDxZtnt3Ge34jdGC1o4BxjpZkXgd9bHWCLqddRMB2byGNi" },
        ],
        refused: "The keeper key tried to withdraw 0.01 SOL to itself. Phoenix refused: “Incorrect authority provided.”",
        cta: { label: "Watch it live", href: "/app?multisig=9AgaeVEBBcrNo3RCtpRHbFaYVGFWmRRCkfPNjMRmZJvf" },
      },
    ],
  },
  closing: {
    title: "Start protecting your runway.",
    sub: "Paste your Squads multisig to see your treasury, or explore the example.",
    label: "Squads multisig address",
    placeholder: "Paste a multisig address",
    submit: "Load treasury",
    example: "Explore the example treasury",
  },
  footer: {
    line: "Your runway, held.",
    built: "Built on Squads v4 and Phoenix perps, on Solana mainnet.",
    code: "Source on GitHub", codeHref: "https://github.com/Sam-Rytech/cairn", open: "Open a treasury",
    example: "Example treasury", exampleHref: "/app?multisig=9AgaeVEBBcrNo3RCtpRHbFaYVGFWmRRCkfPNjMRmZJvf",
    terms: "Terms", privacy: "Privacy", cookies: "Cookies", top: "Back to the top",
  },
};
