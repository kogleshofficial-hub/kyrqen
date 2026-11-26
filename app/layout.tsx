import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "KYRQEN | Freight paperwork, made operational.",
    template: "%s | Kyrqen"
  },
  description: "Document intelligence for global freight operations. Turn freight documents into structured shipment records that teams can review.",
  metadataBase: new URL("https://kyrqenpro.vercel.app"),
  applicationName: "KYRQEN"
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
