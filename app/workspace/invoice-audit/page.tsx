import type { Metadata } from "next";
import ExtraChecksTabs from "@/components/ExtraChecksTabs";
import { redirect } from "next/navigation";
import CarrierInvoiceAuditWorkbench from "@/components/CarrierInvoiceAuditWorkbench";
import { createClient } from "@/lib/supabase/server";
import { dynamicTable } from "@/lib/supabase/dynamic";
import type { FinancialChargeRecord } from "@/lib/intelligence/carrier-invoice-audit";

export const metadata: Metadata = { title: "Carrier invoice audit" };
export const dynamic = "force-dynamic";

function rows<T = Record<string, unknown>>(value: unknown): T[] {
  return Array.isArray(value)
    ? value.filter((item) => Boolean(item) && typeof item === "object" && !Array.isArray(item)) as T[]
    : [];
}

export default async function CarrierInvoiceAuditPage() {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) redirect("/login");

  const { data: organizations, error: organizationError } = await supabase
    .from("organizations")
    .select("id, name, slug")
    .order("created_at", { ascending: true });

  if (organizationError) {
    return (
      <main className="dashboard-shell">
<section className="dashboard-main">
        <ExtraChecksTabs /><div className="dashboard-alert" role="alert">Workspace access could not be loaded. Refresh the page or check workspace membership.</div></section>
      </main>
    );
  }

  const orgs = organizations ?? [];
  const organizationIds = orgs.map((org) => org.id);
  if (!organizationIds.length) redirect("/dashboard");

  const [shipmentResult, documentResult, chargeResult] = await Promise.all([
    supabase.from("shipments")
      .select("id, organization_id, reference, destination_port", { count: "exact" })
      .in("organization_id", organizationIds)
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase.from("documents")
      .select("id, organization_id, file_name, document_type, extraction_review_status", { count: "exact" })
      .in("organization_id", organizationIds)
      .order("created_at", { ascending: false })
      .limit(2000),
    dynamicTable(supabase, "shipment_financial_charge_items")
      .select("id, organization_id, shipment_id, charge_kind, direction, description, amount, currency, reference_number, source_document_id, evidence_note, customer_billed, customer_invoice_reference, incurred_at, created_at", { count: "exact" })
      .in("organization_id", organizationIds)
      .order("created_at", { ascending: false })
      .limit(2000)
  ]);

  const queryError = shipmentResult.error || documentResult.error || chargeResult.error;
  const historyLimitReached = (shipmentResult.count ?? 0) > 1000
    || (documentResult.count ?? 0) > 2000
    || (chargeResult.count ?? 0) > 2000;

  return (
    <main className="dashboard-shell">
<section className="dashboard-main protection-main">
        {queryError ? (
          <div className="dashboard-alert" role="alert">Charge, shipment or document evidence could not be loaded completely. No invoice comparison is available. Refresh or check workspace access.</div>
        ) : null}
        <CarrierInvoiceAuditWorkbench
          organizations={orgs as unknown as Record<string, unknown>[]}
          shipments={rows(shipmentResult.data)}
          documents={rows(documentResult.data)}
          charges={queryError || historyLimitReached ? [] : rows<FinancialChargeRecord>(chargeResult.data)}
          historyLimitReached={historyLimitReached}
        />
      </section>
    </main>
  );
}
