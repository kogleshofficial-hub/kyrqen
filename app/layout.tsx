import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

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
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
