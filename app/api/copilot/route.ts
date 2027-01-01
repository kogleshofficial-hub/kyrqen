import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { validateISO6346ContainerNumber } from "@/lib/compliance/iso6346";
import { validateIataAirWaybillNumber } from "@/lib/compliance/tradeValidator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type WorkspaceDoc = {
  id: string;
  file_name: string;
  document_type: string;
  processing_status: string;
  extraction_review_status: string;
  missing_fields: string[];
  processing_error: string | null;
  extracted_data: Record<string, unknown> | null;
};

type FreightPreferences = {
  strictContainer: boolean;
  strictWeight: boolean;
  weightTolerance: number;
  incoterms: boolean;
  supplierLanguage: "en" | "ms" | "zh" | "es";
};

const incotermNotes: Record<string, string> = {
  EXW: "The seller makes the goods available at the named place. The buyer normally arranges collection, main transport and export steps. Risk passes when the goods are placed at the buyer's disposal, not loaded.",
  FCA: "The seller delivers the goods to the buyer's carrier at the named place. Risk passes at that delivery point. The seller handles export clearance.",
  FAS: "The seller places the goods alongside the named vessel at the port of shipment. Risk passes there. This rule is for sea and inland waterway transport.",
  FOB: "The seller delivers the goods on board the buyer's nominated vessel at the named port of shipment. Risk passes when the goods are on board.¶»§q«^