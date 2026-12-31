import type { ReactNode } from "react";
import { PublicSiteHeader } from "@/components/PublicSiteHeader";
import { PublicSiteFooter } from "@/components/PublicSiteFooter";

export function PublicPageCard({ children }: { children: ReactNode }) {
  return (
    <article className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-sm sm:p-8 [&_h2]:mb-3 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-[#0F172A] [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-[#0F172A] [&_p]:leading-relaxed [&_p]:text-[#334155] [&_li]:leading-relaxed [&_li]:text-[#334155] [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5 [&_a]:font-semibold [&_a]:text-blue-700 [&_a]:underline [&_a]:underline-offset-2">
      {children}
    </article>
  );
}

export function PublicPageShell({ eyebrow, title, description, children }: {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <main className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      <PublicSiteHeader />
      <section className="mx-auto w-full max-w-4xl px-6 py-12">
        <header className="mb-8">
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.16em] text-blue-700">{eyebrow}</p>
          <h1 className="max-w-3xl text-3xl font-extrabold tracking-tight text-[#0F172A] sm:text-4xl">{title}</h1>
          <p className="mt-4 max-w-3xl text-base leading-relaxed text-[#334155]">{description}</p>
        </header>
        <div className="grid gap-6">{children}</div>
      </section>
      <PublicSiteFooter />
    </main>
  );
}
