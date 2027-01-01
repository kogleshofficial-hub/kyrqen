import type { ReactNode } from "react";
import { PublicPageShell } from "@/components/PublicPageShell";

export function MarketingPage({ eyebrow, title, description, children }: {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <PublicPageShell eyebrow={eyebrow} title={title} description={description}>
      {children}
    </PublicPageShell>
  );
}
