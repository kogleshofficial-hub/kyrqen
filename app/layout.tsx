import type { Metadata } from "next";
import type { ReactNode } from "react";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-plus-jakarta",
  weight: ["400", "500", "600", "700"],
  display: "swap"
});

const jetBrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  weight: ["400", "500", "600"],
  display: "swap"
});

export const metadata: Metadata = {
  title: {
    default: "Kyrqen — Freight document & risk intelligence.",
    template: "%s | Kyrqen"
  },
  description: "Freight document intelligence for operations teams. Extract source evidence, reconcile shipment records and keep approvals with human operators.",
  metadataBase: new URL("https://kyrqenpro.vercel.app"),
  applicationName: "Kyrqen",
  verification: {
    google: "LI6z3Avdq6RsVP2faZ6nlhcbRwvnMIdjJkrSBygvnZM"
  }
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={plusJakarta.variable + " " + jetBrainsMono.variable}>
      <body>{children}</body>
    </html>
  );
}
