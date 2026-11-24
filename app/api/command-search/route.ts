import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SHIPMENT_COLUMNS = "id, organization_id, reference, tracking_number, carrier, consignee, bill_of_lading_number, air_waybill_number, vehicle_registration, container_numbers, origin_port, destination_port, status, created_at, vessel_eta, demurrage_deadline, free_time_days";
const DOCUMENT_COLUMNS = "id, organization_id, shipment_id, document_type, processing_status, extraction_review_status, approved_at, file_name, file_size, missing_fields, processing_error, created_at";

function response(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}

export async function GET(request: NextRequest) {
  if (request.headers.get("x-kyrqen-request") !== "1") {
    return response({ error: "Request verification failed." }, 403);
  }

  const origin = request.headers.get("origin");
  const configuredUrl = process.env.NEXT_PUBLIC_APP_URL;
  let applicationOrigin = new URL(request.url).origin;
  if (configuredUrl) {
    try {
      applicationOrigin = new URL(configuredUrl).origin;
    } catch {
      return response({ error: "The application URL is not configured correctly." }, 500);
    }
  }
  if (origin) {
    try {
      if (new URL(origin).origin !== applicationOrigin) {
        return response({ error: "Cross-origin requests are not accepted." }, 403);
      }
    } catch {
      return response({ error: "Invalid request origin." }, 403);
    }
  }

  const rawQuery = request.nextUrl.searchParams.get("q") ?? "";
  const query = rawQuery.replace(/[^A-Za-z0-9 .\/-]/g, "").trim().slice(0, 80);
  if (query.length < 2) return response({ shipments: [], documents: [] });

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return response({ error: "Authentication required." }, 401);

  const { data: memberships, error: membershipError } = await supabase
    .from("organization_members")
    .select("organization_id")
    .eq("user_id", auth.user.id);

  if (membershipError) {
    return response({ error: "Workspace access could not be verified." }, 500);
  }

  const organizationIds = [...new Set((memberships ?? []).map((membership) => membership.organization_id))];
  if (organizationIds.length === 0) return response({ shipments: [], documents: [] });

  const pattern = "%" + query + "%";
  const containerNumber = query.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const shipmentQueries = await Promise.all([
    supabase.from("shipments").select(SHIPMENT_COLUMNS).in("organization_id", organizationIds).ilike("reference", pattern).limit(5),
    supabase.from("shipments").select(SHIPMENT_COLUMNS).in("organization_id", organizationIds).ilike("tracking_number", pattern).limit(5),
    supabase.from("shipments").select(SHIPMENT_COLUMNS).in("organization_id", organizationIds).ilike("bill_of_lading_number", pattern).limit(5),
    supabase.from("shipments").select(SHIPMENT_COLUMNS).in("organization_id", organizationIds).ilike("air_waybill_number", pattern).limit(5),
    supabase.from("shipments").select(SHIPMENT_COLUMNS).in("organization_id", organizationIds).ilike("consignee", pattern).limit(5),
    supabase.from("shipments").select(SHIPMENT_COLUMNS).in("organization_id", organizationIds).contains("container_numbers", [containerNumber]).limit(5)
  ]);

  const failedShipmentQuery = shipmentQueries.find((result) => result.error);
  if (failedShipmentQuery?.error) {
    console.error("[Kyrqen] Command search failed:", failedShipmentQuery.error.code);
    return response({ error: "Shipment search is temporarily unavailable." }, 500);
  }

  type SearchShipmentRow = NonNullable<(typeof shipmentQueries)[number]["data"]>[number];
  const shipmentMap = new Map<string, SearchShipmentRow>();
  for (const result of shipmentQueries) {
    for (const shipment of result.data ?? []) shipmentMap.set(shipment.id, shipment);
  }

  const { data: documents, error: documentError } = await supabase
    .from("documents")
    .select(DOCUMENT_COLUMNS)
    .in("organization_id", organizationIds)
    .ilike("file_name", pattern)
    .order("created_at", { ascending: false })
    .limit(8);

  if (documentError) {
    console.error("[Kyrqen] Command document search failed:", documentError.code);
    return response({ error: "Document search is temporarily unavailable." }, 500);
  }

  return response({
    shipments: [...shipmentMap.values()].slice(0, 12),
    documents: documents ?? []
  });
}
