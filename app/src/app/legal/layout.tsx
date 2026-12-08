import Link from "next/link";
import { CairnMark } from "@/components/CairnMark";
import "./legal.css";

const PAGES = [
  { href: "/legal/terms", label: "Terms" },
  { href: "/legal/privacy", label: "Privacy" },
  { href: "/legal/cookies", label: "Cookies" },
];

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="legal">
      <header className="legal-head">
        <Link href="/" className="legal-logo"><CairnMark /><b>Cairn</b></Link>
        <nav aria-label="Legal">{PAGES.map((p) => <Link key={p.href} href={p.href}>{p.label}</Link>)}</nav>
      </header>
      <main className="legal-body">{children}</main>
      <footer className="legal-foot">
        <span>© 2026 Cairn</span>
        <Link href="/">Back to Cairn →</Link>
      </footer>
    </div>
  );
}
