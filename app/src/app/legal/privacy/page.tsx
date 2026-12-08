import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy · Cairn" };
const REPO = "https://github.com/Sam-Rytech/cairn";

export default function Privacy() {
  return (
    <article>
      <h1>Privacy</h1>
      <p className="legal-updated">Last updated 8 December 2026</p>
      <p className="legal-lede">Cairn has no accounts, no analytics and no advertising. It handles only what it needs to show a treasury and run the hedge.</p>

      <h2>What we handle</h2>
      <ul>
        <li><strong>Multisig addresses you enter.</strong> Our server uses them to read your treasury from Solana. They are public on-chain addresses; we don&apos;t store them on our side.</li>
        <li><strong>Your wallet&apos;s public address</strong>, when you connect a wallet to sign proposals. Signing happens in your wallet; we never see private keys.</li>
        <li><strong>Hedge rules.</strong> If a member sets a rule for the keeper, the keeper stores the rule, when it was set and the public address that set it, in its log.</li>
        <li><strong>Transactions you send.</strong> Signed transactions pass through our server on their way to Solana, where they become public.</li>
      </ul>

      <h2>Stored in your browser</h2>
      <p>The treasury view remembers the last multisig you opened and your monthly spend, and your wallet adapter remembers which wallet you used. These stay in your browser&apos;s local storage. See the <a href="/legal/cookies">cookie policy</a>.</p>

      <h2>Services involved</h2>
      <ul>
        <li>Vercel hosts this site and its API; Render hosts the keeper. Both keep standard request logs, such as IP address and browser type.</li>
        <li>A Solana RPC provider receives the on-chain reads and transactions our server sends.</li>
        <li>The hero&apos;s 3D model loads from a content delivery network (Amazon CloudFront), which sees your IP address.</li>
        <li>Fonts are served from this site, not from Google.</li>
      </ul>

      <h2>What we don&apos;t do</h2>
      <p>We don&apos;t sell or share personal data, track you across sites, or build profiles.</p>

      <h2>Contact</h2>
      <p>Questions or requests go to the issues page of the <a href={REPO} target="_blank" rel="noreferrer">GitHub repository</a>.</p>
    </article>
  );
}
