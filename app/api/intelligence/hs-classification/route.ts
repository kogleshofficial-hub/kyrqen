import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { dynamicTable } from "@/lib/supabase/dynamic";
import { rankTariffCandidates, type TariffCatalogueCandidate } from "@/lib/intelligence/financial-protection";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RequestSchema = z.object({
  documentId: z.string().uuid(),
  lineItemIndex: z.number().int().min(0).max(249),
  jurisdiction: z.string().regex(/^[A-Za-z]{2}$/)
}).strict();

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const parsed = RequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "A document, line-item index and jurisdiction are required." }, { status: 400 });

  const { data: document, error: documentError } = await supabase
    .from("documents").select("id, organization_id, file_name, extracted_data, field_evidence")
    .eq("id", parsed.data.documentId).maybeSingle();
  if (documentError || !document) return NextResponse.json({ error: "Document not found in an accessible workspace." }, { status: 404 });

  const { data: membership } = await supabase.from("organization_members")
    .select("role").eq("organization_id", document.organization_id).eq("user_id", user.id).maybeSingle();
  if (!membership || !["owner", "admin", "org_admin", "ops", "senior_operator", "junior_clerk", "finance"].includes(String(membership.role))) {
    return NextResponse.json({ error: "Your workspace role cannot request tariff suggestions." }, { status: 403 });
  }

  const extracted = record(document.extracted_data);
  const lineItems = Array.isArray(extracted.line_items) ? extracted.line_items : [];
  const item = record(lineItems[parsed.data.lineItemIndex]);
  const description = typeof item.description === "string" ? item.description.trim() : "";
  if (!description) return NextResponse.json({ error: "This invoice line has no explicit product description to classify." }, { status: 422 });

  const today = new Date().toISOString().slice(0, 10);
  const catalogue = await dynamicTable(supabase, "organization_tariff_entries")
    .select("jurisdiction, tariff_code, description, duty_rate, duty_type, currency, effective_from, effective_until, source_name, source_url, source_version")
    .eq("organization_id", document.organization_id)
    .eq("jurisdiction", parsed.data.jurisdiction.toUpperCase())
    .lte("effective_from", today)
    .order("effective_from", { ascending: false })
    .limit(5000);

  if (catalogue.error) return NextResponse.json({ error: "The workspace tariff catalogue could not be read." }, { status: 500 });
  const entries = Array.isArray(catalogue.data)
    ? catalogue.data.filter((row) => {
      const entry = row as Record<string, unknown>;
      return !entry.effective_until || String(entry.effective_until) >= today;
    }) as unknown as TariffCatalogueCandidate[]
    : [];
  if (!entries.length) {
    return NextResponse.json({
      status: "NO_TARIFF_DATA",
      jurisdiction: parsed.data.jurisdiction.toUpperCase(),
      sourceDocument: document.file_name,
      itemDescription: description,
      suggestions: [],
      message: "No current, licence-attested tariff catalogue is configured for this workspace and jurisdiction. Import an authorized destination-country tariff file first."
    });
  }

  const suggestions = rankTariffCandidates(description, entries, parsed.data.jurisdiction.toUpperCase());
  return NextResponse.json({
    status: suggestions.length ? "SUGGESTIONS_AVAILABLE" : "NO_TEXT_MATCH",
    jurisdiction: parsed.data.jurisdiction.toUpperCase(),
    sourceDocument: document.file_name,
    itemDescription: description,
    suggestions,
    note: "The relevance score measures lexical similarity to this workspace's catalogue descriptions. It is not a probability, classification opinion or customs ruling. National tariff extensions, product composition, function, origin and legal notes require qualified human verification.",
    catalogueRowsReviewed: entries.length,
    catalogueReadLimit: 5000
  }, { headers: { "Cache-Control": "private, no-store" } });
}
