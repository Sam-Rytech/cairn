import type { Metadata } from "next";
import { Schibsted_Grotesk } from "next/font/google";
import "@solana/wallet-adapter-react-ui/styles.css";
import "./globals.css";
import { Providers } from "./providers";

const grotesk = Schibsted_Grotesk({ subsets: ["latin"], variable: "--font-grotesk", display: "swap" });

export const metadata: Metadata = {
  title: "Cairn: steady runway for your SOL treasury",
  description: "Hedge a Squads treasury's SOL on Phoenix so your runway holds when SOL falls. Funds never leave the multisig.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={grotesk.variable}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
