import type { Metadata } from "next";

export const metadata: Metadata = { title: "Terms · Cairn" };
const REPO = "https://github.com/Sam-Rytech/cairn";

export default function Terms() {
  return (
    <article>
      <h1>Terms of use</h1>
      <p className="legal-updated">Last updated 8 December 2026</p>
      <p className="legal-lede">Cairn is open-source software built for a Solana hackathon. It helps a Squads multisig hedge its SOL on Phoenix perps. By using it you accept these terms.</p>

      <h2>What Cairn is</h2>
      <p>Cairn prepares Squads proposals that move SOL from your vault into the vault&apos;s own Phoenix account and give a keeper key the right to trade that account. The keeper keeps a short SOL perpetual position the same size as the SOL you protect. Your members review and approve every proposal in your own multisig; Cairn never holds your funds.</p>

      <h2>What the keeper can and can&apos;t do</h2>
      <ul>
        <li>It can open, resize and close the SOL short, and cancel its own orders.</li>
        <li>It can&apos;t withdraw SOL or USDC, or touch anything else in your vault. Phoenix enforces this; it is not a promise we keep by choice.</li>
        <li>Your multisig can take its trading rights back at any time with one proposal.</li>
      </ul>

      <h2>Not audited</h2>
      <p>Cairn&apos;s code has not had a security audit. The keeper is a single key run by the Cairn team, its order size is capped in code, and it stops itself if an order doesn&apos;t show up on Phoenix. Use amounts you can afford to lose.</p>

      <h2>Risks you take on</h2>
      <ul>
        <li>A hedge moves your dollar value toward flat. If SOL rises, the short loses what your SOL gains.</li>
        <li>Perpetual positions pay or earn funding, pay trading fees, and can be liquidated if the account runs short of margin.</li>
        <li>Phoenix, Squads, Solana, price oracles and RPC providers can fail, pause or behave unexpectedly. The keeper can go offline.</li>
        <li>Charts and runway figures on this site are illustrations, not forecasts.</li>
      </ul>

      <h2>No advice</h2>
      <p>Nothing on this site is financial, investment, legal or tax advice. You decide what to protect and when.</p>

      <h2>No warranty</h2>
      <p>Cairn is provided as is, without warranties of any kind. To the extent the law allows, the people who built it aren&apos;t liable for losses from using it, including losses from bugs, outages, market moves or third-party protocols.</p>

      <h2>Changes and contact</h2>
      <p>We may update these terms; the date above shows the latest version. Questions go to the issues page of the <a href={REPO} target="_blank" rel="noreferrer">GitHub repository</a>.</p>
    </article>
  );
}
