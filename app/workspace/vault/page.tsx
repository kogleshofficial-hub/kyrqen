import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Sealed shipment archive" };
export const dynamic = "force-dynamic";

export default async function ShipmentVaultPage() {
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) redirect("/login");
  const { data: organizations, error } = await supabase.from("organizations").select("id, name").order("created_at", { ascending: true });
  if (error) return <main className="dashboard-shell"><section className="dashboard-main"><div className="dashboard-alert" role="alert">Workspace access could not be checked.</div></section></main>;
  const ids = (organizations ?? []).map((item) => item.id);
  if (!ids.length) redirect("/dashboard");
  const [shipmentsResult, documentsResult, auditResult] = await Promise.all([
    supabase.from("shipments").select("id, organization_id, reference, tracking_number, carrier, vessel_or_flight_number, origin_port, destination_port, container_numbers, gross_weight, weight_unit, status, created_at, updated_at").in("organization_id", ids).order("created_at", { ascending: false }).limit(200),
    supabase.from("documents").select("id, organization_id, shipment_id, file_name, document_type, processing_status, extraction_review_status, approved_at, created_at").¶»§q«^