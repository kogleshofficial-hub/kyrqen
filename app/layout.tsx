import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import CommandPalette from "@/components/CommandPalette";

export const metadata: Metadata = {
  title: {
    default: "Kyrqen — Freight paperwork, made operational.",
    template: "%s | Kyrqen"
  },
  description: "Document intelligence for global freight operations. Turn freight documents into structured shipment records that teams can review.",
  metadataBase: new URL("https://kyrqen.io"),
  applicationName: "Kyrqen"
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <CommandPalette />
      </body>
    </html>
  );
}
