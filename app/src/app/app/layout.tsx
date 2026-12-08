import "@solana/wallet-adapter-react-ui/styles.css";
import { Providers } from "../providers";

// Wallet code is only needed on the treasury view, so the landing page never downloads it.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <Providers>{children}</Providers>;
}
