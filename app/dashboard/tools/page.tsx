import type { Metadata } from "next";
import { redirect } from "next/navigation";
import ExtraChecksTabs from "@/components/ExtraChecksTabs";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Extra checks" };
export const dynamic = "force-dynamic";

export default async function DashboardToolsPage() {
  const supabase = await createClient();
  const { data: auth, error } = await supabase.auth.getUser();
  if (error || !auth.user) redirect("/login");

  return (
    <main className="dashboard-shell">
      <section className="dashboard-main">
        <div className="eyebrow">WORKSPACE / EXTRA CHECKS</div>
        <div className="dashboard-title-row">
          <div>
            <h1>Extra Checks</h1>
            <p className="dashboard-subtitle">Open a focused check for charges, payment terms or supplier history.</p>
          </div>
        </div>
        <ExtraChecksTabs />
      </section>
    </main>
  );
}
