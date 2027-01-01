import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Sign in to export workspace data." }, { status: 401 });
  const { data: organizations, error: orgError } = await supabase.from("organizations").select("id, name, slug, created_at").order("created_at", { ascending: true });
  if (orgError) return NextResponse.json({ error: "Workspace data could not be loaded." }, { status: 500 });
  const ids = (organizations ?? []).map(row => row.id);
  const account = {
    id: auth.user.id,
    email: auth.user.email,
    fullName: typeof auth.user.user_metadata?.full_name === "string" ? auth.user.user_metadata.full_name : null,
    preferences: auth.user.user_metadata?.kyrqen_preferences ?? {}
  };
  if (!ids.length) return NextResponse.json({ exportedAt: new Date().toISOString(), account, organizations: [], members: [], shipments: [], documents: [] });
  const [shipments, documents, members] = await Promise.all([
    supabase.from("shipments").select("*").in("organization_id", ids),
    supabase.from("documents").select("id, organization_id, shipment_id, document_type, processing_status, extraction_review_status, approved_at, file_name, file_size, missing_fields, processing_error, extracted_data, field_evidence, created_at").in("organization_id", ids),
    supabase.from("organization_members").select("organization_id, role, created_at").in("organization_id", ids)
  ]);
  if (shipments.error || documents.error || members.error) return NextResponse.json({ error: "Some workspace records could not be exported. Check your access and try again." }, { status: 500 });
  return NextResponse.json({ exportedAt: new Date().toISOString(), account, organizations, members: members.data ?? [], shipments: shipments.data ?? [], documents: documents.data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}
