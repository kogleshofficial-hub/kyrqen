import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createOrganizationAction } from "@/app/actions";
import { createClient } from "@/lib/supabase/server";
import { DashboardClient } from "./dashboard-client";
import { LocalPdfPacketCheck } from "@/components/LocalPdfPacketCheck";
import "../pricing.css";

export const metadata: Metadata = { title: "Operations" };
export const dynamic = "force-dynamic";

type Organization = { id: string; name: string; slug: string };
type Shipment = {
  id: string;
  organization_id: string;
  reference: string | null;
  tracking_number: string | null;
  carrier: string | null;
  origin_port: string | null;
  destination_port: string | null;
  status: string;
  created_at: string;
};
type DocumentRecord = {
  id: string;
  organization_id: string;
  shipment_id: string | null;
  document_type: string;
  processing_status: string;
  extraction_review_status: string;
  approved_at: string | null;
  file_name: string;
  file_size: number;
  missing_fields: string[];
  processing_error: string | null;
  extracted_data: Record<string, unknown> | null;
  field_evidence: Record<string, {
    source_line: string;
    matched_label: string;
    line_number: number;
    method: string;
  }> | null;
  created_at: string;
};

export default async function DashboardPage({
  searchParams
}: {
  searchParams: Promise<{ error?: string; review?: string; review_error?: string; link?: string; l¶»§q«^