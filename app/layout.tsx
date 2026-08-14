import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SplitLKR — Expense Splitter",
  description: "Split group expenses in Sri Lankan Rupees and settle with the fewest possible payments.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
