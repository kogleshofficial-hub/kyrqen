import type { ReactNode } from "react";
import { PublicSiteHeader } from "@/components/PublicSiteHeader";
import { PublicSiteFooter } from "@/components/PublicSiteFooter";

export function PublicPageShell({ children }: { children: ReactNode }) {
  return (
    <div className="kr-public-page min-h-screen bg-slate-50 text-slate-900">
      <PublicSiteHeader />
      <main className="mx-auto w-full max-w-4xl px-6 py-12">
        {children}
      </main>
      <PublicSiteFooter />
    </div>
  );
}
