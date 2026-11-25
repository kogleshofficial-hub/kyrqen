"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { Json } from "@/types/database.types";
import { createClient } from "@/lib/supabase/server";

const UUIDSchema = z.string().uuid();

const CorrectableFieldSchema = z.enum([
  "document_type",
  "bill_of_lading_number",
  "house_bill_of_lading_number",
  "booking_reference",
  "shipment_reference",
  "tracking_number",
  "carrier",
  "scac",
  "vessel_or_flight_number",
  "shipper",
  "consignee",
  "notify_party",
  "origin_port",
  "destination_port",
  "origin_unlocode",
  "destination_unlocode",
  "container_numbers",
  "gross_weight",
  "weight_unit",
  "net_weight",
  "net_weight_unit",
  "package_count",
  "package_unit",
  "measurement_cbm",
  "incoterms",
  "trade_terms",
  "freight_payment_terms",
  "declared_value",
  "declared_currency",
  "hs_codes",
  "cargo_description"
]);

const ProposalFormSchema = z.object({
  shipmentId: UUIDSchema,
  documentId: UUIDSchema,
  fieldKey: CorrectableFieldSchema,
  proposedValue: z.string().min(1).max(8000),
  note: z.string().trim().min(3).max(2000)
}).strict();

const DecisionFormSchema = z.object({
  shipmentId: UUIDSchema,
  correctionId: UUIDSchema,
  decision: z.enum(["accept", "reject"]),
  note: z.string().trim().min(3).max(2000)
}).strict();

const FindingFormSchema = z.object({
  shipmentId: UUIDSchema,
  discrepancyId: UUIDSchema,
  resolution: z.enum(["resolved", "accepted", "false_positive"]),
  note: z.string().trim().min(3).max(2000)
}).strict();

function reviewPath(shipmentId: string): string {
  return "/workspace/shipments/" + shipmentId + "/review";
}

function returnWithError(shipmentId: string, error: string): never {
  redirect(reviewPath(shipmentId) + "?error=" + encodeURIComponent(error));
}

function returnWithStatus(shipmentId: string, status: string): never {
  redirect(reviewPath(shipmentId) + "?status=" + encodeURIComponent(status));
}

async function requireAuthenticatedUser() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect("/login");
  return { supabase, user: data.user };
}

export async function proposeFieldCorrectionAction(formData: FormData): Promise<never> {
  const parsed = ProposalFormSchema.safeParse({
    shipmentId: String(formData.get("shipmentId") ?? ""),
    documentId: String(formData.get("documentId") ?? ""),
    fieldKey: String(formData.get("fieldKey") ?? ""),
    proposedValue: String(formData.get("proposedValue") ?? ""),
    note: String(formData.get("note") ?? "")
  });

  const rawShipmentId = String(formData.get("shipmentId") ?? "");
  if (!parsed.success) {
    if (UUIDSchema.safeParse(rawShipmentId).success) {
      returnWithError(rawShipmentId, "invalid_correction");
    }
    redirect("/dashboard");
  }

  let proposedValue: Json;
  try {
    proposedValue = JSON.parse(parsed.data.proposedValue) as Json;
  } catch {
    returnWithError(parsed.data.shipmentId, "invalid_json");
  }

  const { supabase } = await requireAuthenticatedUser();
  const { error } = await supabase.rpc("propose_shipment_field_correction", {
    p_document_id: parsed.data.documentId,
    p_field_key: parsed.data.fieldKey,
    p_proposed_value: proposedValue,
    p_note: parsed.data.note
  });

  if (error) {
    console.error("[Kyrqen] Field correction proposal failed:", error.code);
    const reason = error.code === "42501" ? "forbidden"
      : error.code === "23505" ? "pending_exists"
        : error.code === "22023" ? "invalid_correction"
          : "correction_failed";
    returnWithError(parsed.data.shipmentId, reason);
  }

  revalidatePath(reviewPath(parsed.data.shipmentId));
  returnWithStatus(parsed.data.shipmentId, "correction_proposed");
}

export async function decideFieldCorrectionAction(formData: FormData): Promise<never> {
  const parsed = DecisionFormSchema.safeParse({
    shipmentId: String(formData.get("shipmentId") ?? ""),
    correctionId: String(formData.get("correctionId") ?? ""),
    decision: String(formData.get("decision") ?? ""),
    note: String(formData.get("note") ?? "")
  });

  const rawShipmentId = String(formData.get("shipmentId") ?? "");
  if (!parsed.success) {
    if (UUIDSchema.safeParse(rawShipmentId).success) {
      returnWithError(rawShipmentId, "invalid_decision");
    }
    redirect("/dashboard");
  }

  const { supabase } = await requireAuthenticatedUser();
  const { data, error } = await supabase.rpc("decide_shipment_field_correction", {
    p_correction_id: parsed.data.correctionId,
    p_decision: parsed.data.decision,
    p_note: parsed.data.note
  });

  if (error) {
    console.error("[Kyrqen] Field correction decision failed:", error.code);
    const reason = error.code === "42501" ? "forbidden"
      : error.code === "40001" ? "stale_field"
        : error.code === "55000" ? "already_decided"
          : "decision_failed";
    returnWithError(parsed.data.shipmentId, reason);
  }

  revalidatePath(reviewPath(parsed.data.shipmentId));
  const decisionResult = data as unknown as { shipment_field_key?: string | null };
  const successStatus = parsed.data.decision === "reject"
    ? "correction_rejected"
    : decisionResult?.shipment_field_key
      ? "correction_accepted_shipment"
      : "correction_accepted_document";
  returnWithStatus(parsed.data.shipmentId, successStatus);
}

export async function resolveShipmentFindingAction(formData: FormData): Promise<never> {
  const parsed = FindingFormSchema.safeParse({
    shipmentId: String(formData.get("shipmentId") ?? ""),
    discrepancyId: String(formData.get("discrepancyId") ?? ""),
    resolution: String(formData.get("resolution") ?? ""),
    note: String(formData.get("note") ?? "")
  });

  const rawShipmentId = String(formData.get("shipmentId") ?? "");
  if (!parsed.success) {
    if (UUIDSchema.safeParse(rawShipmentId).success) {
      returnWithError(rawShipmentId, "invalid_resolution");
    }
    redirect("/dashboard");
  }

  const { supabase } = await requireAuthenticatedUser();
  const { error } = await supabase.rpc("resolve_shipment_discrepancy", {
    p_discrepancy_id: parsed.data.discrepancyId,
    p_resolution: parsed.data.resolution,
    p_note: parsed.data.note
  });

  if (error) {
    console.error("[Kyrqen] Reconciliation finding resolution failed:", error.code);
    const reason = error.code === "42501" ? "forbidden"
      : error.code === "55000" ? "already_resolved"
        : "resolution_failed";
    returnWithError(parsed.data.shipmentId, reason);
  }

  revalidatePath(reviewPath(parsed.data.shipmentId));
  returnWithStatus(parsed.data.shipmentId, "finding_resolved");
}
