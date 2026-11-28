import type { Metadata } from "next";
import "./globals.css";
import "@solana/wallet-adapter-react-ui/styles.css";
import { WalletProviders } from "./providers";
export const metadata: Metadata = { title: "Pass — Your world. One Pass away.", description: "Discover experiences, own your ticket and move freely with Pass." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><WalletProviders>{children}</WalletProviders></body></html>;
}
