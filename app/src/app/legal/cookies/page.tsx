import type { Metadata } from "next";

export const metadata: Metadata = { title: "Cookies · Cairn" };

export default function Cookies() {
  return (
    <article>
      <h1>Cookies</h1>
      <p className="legal-updated">Last updated 8 December 2026</p>
      <p className="legal-lede">Cairn sets no cookies, so there&apos;s nothing to accept or decline.</p>

      <h2>What we keep in your browser instead</h2>
      <p>A few values sit in your browser&apos;s local storage. They never leave your device on their own, and they only exist after you use the treasury view.</p>
      <ul>
        <li><code>cairn.multisig</code>: the last multisig you opened, so it loads next time.</li>
        <li><code>cairn.burn</code>: the monthly spend you entered.</li>
        <li><code>walletName</code>: which wallet you connected, so it can reconnect.</li>
      </ul>

      <h2>Removing them</h2>
      <p>Clear this site&apos;s data in your browser settings, or clear the multisig field in the treasury view. Nothing else changes.</p>

      <h2>Third parties</h2>
      <p>We run no analytics or ad scripts. Our hosting providers may log requests as described in the <a href="/legal/privacy">privacy policy</a>, but they don&apos;t set cookies through this site.</p>
    </article>
  );
}
