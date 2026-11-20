import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Kyrqen — Deterministic Intelligence for Global Trade.",
    template: "%s | Kyrqen"
  },
  description: "Deterministic intelligence for global trade. Turn freight documents into evidence-backed shipment drafts that authorized operators can review.",
  metadataBase: new URL("https://kyrqen.io"),
  applicationName: "Kyrqen"
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
