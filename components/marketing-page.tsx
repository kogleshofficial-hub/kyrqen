import type { ReactNode } from "react";
import { PublicPageShell } from "@/components/PublicPageShell";

export function MarketingPage({ eyebrow, title, description, children }: {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <PublicPageShell>
      <header className="mb-8">
        <p className="mb-3 text-xs font-bold uppercase tracking-[0.16em] text-blue-700">{eyebrow}</p>
        <h1 className="max-w-3xl text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">{title}</h1>
        <p className="mt-4 max-w-3xl text-base leading-7 text-slate-600">{description}</p>
      </header>
      <div className="kr-public-content space-y-6 [&>*]:rounded-2xl [&>*]:border [&>*]:border-slate-200 [&>*]:bg-white [&>*]:p-6 [&>*]:shadow-sm [&>h2]:text-lg [&>h2]:font-semibold [&>h2]:text-slate-900 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-slate-900 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-slate-900 [&_p]:leading-relaxed [&_p]:text-slate-700 [&_li]:my-2 [&_li]:leading-relaxed [&_li]:text-slate-700 [&_a]:font-semibold [&_a]:text-blue-700 [&_a]:underline [&_ul]:list-disc [&_ul]:pl-6">
        {children}
      </div>
    </PublicPageShell>
  );
}
