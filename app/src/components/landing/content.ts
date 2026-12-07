// Every word on the landing page. The crash is an illustration, not past performance.
export const EXAMPLE = { sol: 10_000, spendPerMonth: 40_000 } as const;

export const content = {
  nav: { how: "How it works", safety: "What the keeper can do", open: "Open a treasury" },
  hero: {
    eyebrow: "For Squads treasuries that hold SOL",
    titleStart: "Your runway,",
    titleSerif: "held.",
    sub: "Cairn shorts SOL on Phoenix against the SOL your multisig holds, so a crash doesn't cut the months you can pay your team. Your multisig still signs every withdrawal.",
    primary: "Open a treasury",
    secondary: "Watch a crash",
  },
  crash: {
    eyebrow: "Illustration · SOL falls 50% over nine weeks",
    title: "Same crash. Two treasuries.",
    setup: `Both hold ${EXAMPLE.sol.toLocaleString("en-US")} SOL and spend $${EXAMPLE.spendPerMonth.toLocaleString("en-US")} a month.`,
    steps: [
      { title: "Weeks 1–3. SOL starts to slide.", body: "Every dollar the SOL loses is pay the treasury can no longer cover." },
      { title: "Weeks 4–6. SOL keeps falling.", body: "The plain treasury has lost months of runway. The protected one's short has gained what its SOL lost." },
      { title: "Weeks 7–9. SOL halves.", body: "Half the runway is gone without protection. With Cairn, the date you run out hasn't moved." },
    ],
    unprotected: "Plain SOL",
    protected: "With Cairn",
    gapLabel: "Runway Cairn kept",
    footnote: "An illustration of a 50% fall, priced from today's SOL. Not past performance. Funding and fees move the protected line a little.",
  },
  how: {
    eyebrow: "How it works",
    title: "Four steps, all signed by your multisig.",
    steps: [
      { title: "Register the vault", body: "Your Squads vault gets its own Phoenix account. One member pays about 0.028 SOL; the vault doesn't sign." },
      { title: "Propose protection", body: "One proposal deposits SOL into that account and lets the Cairn keeper trade it. Cairn spells out every instruction before you sign." },
      { title: "Members approve", body: "Your usual threshold applies. Approve in Cairn or in the Squads app; both count." },
      { title: "The keeper shorts", body: "Within a minute, the keeper opens a SOL short the same size as the deposit and keeps it matched." },
    ],
    stop: "Stopping is two more proposals: take trading rights back and close the short, then withdraw the SOL to the vault.",
  },
  safety: {
    eyebrow: "What the keeper can do",
    title: "It can trade. It can't take.",
    can: {
      label: "Can",
      items: ["Open, size and close the SOL short on your vault's Phoenix account", "Cancel its own orders"],
    },
    cannot: {
      label: "Can't",
      items: ["Withdraw SOL or USDC, to anyone", "Move anything in your Squads vault", "Keep trading once your multisig takes rights back"],
    },
    proof: "Proof on mainnet",
    links: [
      { label: "Multisig delegates trading to the keeper", href: "https://solscan.io/tx/61rUCawa6pH2hBQUSR57FuvfS6BBH9qNaUWFaCG6jqwu8tZau28ZHvE4u3mSb89SCjovrFrJyqrWYA9sVgsjidDy" },
      { label: "Keeper opens the short", href: "https://solscan.io/tx/5MrLkN1AhA4JZbszFd7xNQQ3kMzBwfewdRisaLyyAYjDxZtnt3Ge34jdGC1o4BxjpZkXgd9bHWCLqddRMB2byGNi" },
    ],
    refused: "When the keeper key tried to withdraw 0.01 SOL to itself, Phoenix refused it: “Incorrect authority provided.”",
    honest: "Not audited. The keeper is one key run by Cairn; its order size is capped in code, and it stops itself if an order doesn't show up on Phoenix.",
  },
  closing: {
    title: "See your own treasury.",
    label: "Squads multisig address",
    placeholder: "Paste a multisig address",
    submit: "Load treasury",
    example: "Or explore the example treasury",
  },
  footer: { built: "Built on Squads v4 and Phoenix perps.", code: "Source on GitHub", codeHref: "https://github.com/Sam-Rytech/cairn" },
};
