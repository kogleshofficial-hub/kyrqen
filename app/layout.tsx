import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Kyrqen — Every shipment. One source of truth.",
    template: "%s | Kyrqen"
  },
  description: "The autonomous intelligence layer for global trade. Turn freight documents into structured shipment operations.",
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
