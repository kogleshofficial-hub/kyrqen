import type { ReactNode } from "react";
import { PublicSiteHeader } from "@/components/PublicSiteHeader";
import { PublicSiteFooter } from "@/components/PublicSiteFooter";

type PublicPageShellProps = {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
};

export function PublicPageShell({ eyebrow, title, description, children }: PublicPageShellProps) {
  return (
    <div className="kr-public-page min-h-screen bg-slate-50 text-slate-900">
      <PublicSiteHeader />
      <main className="min-h-screen bg-slate-50">
        <section className="mx-auto w-full max-w-4xl px-6 py-12">
          <header className="mb-8">
            <p className="mb-3 text-xs font-bold uppercase tracking-[0.16em] text-blue-700">{eyebrow}</p>
            <h1 className="max-w-3xl text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">{title}</h1>
            <p className="mt-4 max-w-3xl text-base leading-relaxed text-slate-700">{description}</p>
          </header>
          <div className="grid gap-6">
            {children}
          </div>
        </section>
      </main>
      <PublicSiteFooter />
    </div>
  );
}
