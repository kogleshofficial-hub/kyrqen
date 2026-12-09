import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Kyrqen | Freight document verification",
    template: "%s | Kyrqen"
  },
  description: "Deterministic freight document verification, source evidence and operator-controlled shipment approval.",
  metadataBase: new URL("https://kyrqenpro.vercel.app"),
  applicationName: "Kyrqen"
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
