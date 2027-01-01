import type { Metadata } from "next";
import type { ReactNode } from "react";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import WorkspaceNavigation from "@/components/workspace-navigation";
import "./globals.css";
import "./design-system.css";
import "./kyrqen-refresh.css";
import "./kyrqen-global.css";
import "./public-light.css";

const plusJakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-plus-jakarta", weight: ["400", "500", "600", "700"], display: "swap" });
const jetBrainsMono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains-mono", weight: ["400", "500", "600"], display: "swap" });

export const metadata: Metadata = {
  title: { default: "Kyrqen — Freight document verification.", template: "%s | Kyrqen" },
  description: "Freight document verification for operations teams. Review source evidence, reconcile shipment records and keep approvals with human operators.",
  metadataBase: new URL("https://kyrqenpro.vercel.app"),
  applicationName: "Kyrqen",
  verification: { google: "LI6z3Avdq6RsVP2faZ6nlhcbRwvnMIdjJkrSBygvnZM" }
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={plusJakarta.variable + " " + jetBrainsMono.variable}>
      <body>
        {children}
        <WorkspaceNavigation />
        <Analytics />
      </body>
    </html>
  );
}
