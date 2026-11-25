import type { Metadata } from "next";
import Link from "next/link";
import { createAnonymousClient } from "@/lib/supabase/anonymous";
import { CounterpartyContributionForm, type CounterpartyIntakeInfo } from "./counterparty-contribution-form";

export const metadata: Metadata = {
  title: "Secure counterparty document intake",
  robots: { index: false, follow: false }
};
export const dynamic = "force-dynamic";

export default async function CounterpartyContributionPage({
  params
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  if (!/^[0-9a-f]{64}$/.test(token)) {
    return <ExpiredIntakeLink />;
  }

  const supabase = createAnonymousClient();
  const { data, error } = await supabase.rpc("get_counterparty_intake_info", {
    p_token: token
  });

  if (error || !data || typeof data !== "object" || !("valid" in data) || data.valid !== true) {
    return <ExpiredIntakeLink />;
  }

  const info = data as unknown as CounterpartyIntakeInfo;

  return (
    <main className="counterparty-portal-shell">
      <header className="counterparty-portal-header">
        <Link className="wordmark" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link>
        <span className="counterparty-secure-label">SECURE DOCUMENT INTAKE</span>
      </header>
      <section className="counterparty-portal-card">
        <div className="counterparty-portal-eyebrow">COUNTERPARTY CONTRIBUTION / {info.label.toUpperCase()}</div>
        <h1>Share shipment documents securely.</h1>
        <p className="counterparty-portal-lead">
          This private link is scoped to one shipment. Uploaded files are stored as source evidence and remain pending human review.
        </p>
        <div className="counterparty-portal-context">
          <div><span>REQUESTED BY</span><strong>{info.organization_name}</strong></div>
          <div><span>SHIPMENT REFERENCE</span><strong>{info.shipment_reference || "Shipment reference not recorded"}</strong></div>
          <div><span>LINK EXPIRES</span><strong>{new Date(info.expires_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</strong></div>
          <div><span>FILES REMAINING</span><strong>{info.remaining_files} of {info.max_files}</strong></div>
        </div>
        <CounterpartyContributionForm token={token} info={info}/>
        <div className="counterparty-portal-security">
          <span className="counterparty-security-dot"/>
          Files are uploaded directly to a private storage bucket. This link cannot access other shipments or workspace records.
        </div>
      </section>
      <footer className="counterparty-portal-footer">
        <span>KYRQEN / GLOBAL TRADE OPERATIONS</span>
        <span>SUBMISSIONS ARE NOT CUSTOMS CLEARANCE OR CARRIER CONFIRMATION</span>
      </footer>
    </main>
  );
}

function ExpiredIntakeLink() {
  return (
    <main className="counterparty-portal-shell">
      <header className="counterparty-portal-header">
        <Link className="wordmark" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link>
        <span className="counterparty-secure-label">SECURE DOCUMENT INTAKE</span>
      </header>
      <section className="counterparty-portal-card counterparty-expired-card">
        <div className="counterparty-portal-eyebrow">LINK UNAVAILABLE</div>
        <h1>This intake link is no longer active.</h1>
        <p className="counterparty-portal-lead">It may have expired, been revoked, or the address may be incomplete. Contact the shipment owner and request a new link.</p>
      </section>
      <footer className="counterparty-portal-footer"><span>KYRQEN / GLOBAL TRADE OPERATIONS</span></footer>
    </main>
  );
}
