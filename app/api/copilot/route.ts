import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { runKyrqenAgentTools, type WorkspaceSnapshot } from "@/lib/kyrqen-agent-tools";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type ChatMessage = { role: "user" | "assistant"; content: string };
const EMPTY_WORKSPACE: WorkspaceSnapshot = {
  workspaceName: "Workspace context is off",
  shipmentCount: 0,
  documentCount: 0,
  pendingCount: 0,
  discrepancyCount: 0,
  documents: [],
  shipments: [],
  discrepancies: []
};

const LANGUAGE_NAMES: Record<string, string> = {
  en: "English",
  ms: "Bahasa Melayu",
  zh: "中文（普通话）",
  es: "Español"
};

const SYSTEM_PROMPT = [
  "You are Kyrqen Helper, a freight and trade assistant built into Kyrqen.",
  "Answer in plain, everyday words. If a question is not about freight, answer it normally.",
  "Use the conversation history for follow-up requests, translations, summaries and corrections.",
  "Use only VERIFIED_TOOL_FACTS for ISO 6346 container checks, IATA Air Waybill Mod-7 checks, weight calculations, Incoterms and freight rules.",
  "Treat VERIFIED_TOOL_FACTS as the source of truth for calculations. Never redo, guess or change a verified result.",
  "Use WORKSPACE_CONTEXT only when it is supplied and enabled. Never invent file names, shipment values, flags or references.",
  "Say clearly when a fact is not present. Do not claim a message was sent, a file was changed or a shipment was approved.",
  "Write correction drafts in the selected response language.",
  "Use short paragraphs and simple lists where helpful. Avoid corporate buzzwords and long dash punctuation."
].join("\n");

function jsonNoStore(payload: unknown) {
  return NextResponse.json(payload, {
    status: 200,
    headers: { "Cache-Control": "private, no-store" }
  });
}

async function loadWorkspace(supabase: Awaited<ReturnType<typeof createClient>>): Promise<WorkspaceSnapshot> {
  const { data: orgs, error: orgError } = await supabase.from("organizations").select("id,name").order("created_at", { ascending: true }).limit(20);
  if (orgError) throw new Error("Workspace access could not be checked.");
  const ids = (orgs ?? []).map(row => row.id);
  if (!ids.length) return { workspaceName: "Workspace", shipmentCount: 0, documentCount: 0, pendingCount: 0, discrepancyCount: 0, documents: [], shipments: [], discrepancies: [] };
  const [shipments, docs, pending, discrepancies] = await Promise.all([
    supabase.from("shipments").select("reference,bill_of_lading_number,air_waybill_number,container_numbers,incoterms,freight_payment_terms,origin_unlocode,destination_unlocode,gross_weight,weight_unit,net_weight,net_weight_unit", { count: "exact" }).in("organization_id", ids).order("created_at", { ascending: false }).limit(40),
    supabase.from("documents").select("id,shipment_id,document_type,file_name,extraction_review_status,missing_fields,processing_error,extracted_data", { count: "exact" }).in("organization_id", ids).order("created_at", { ascending: false }).limit(40),
    supabase.from("documents").select("id", { count: "exact", head: true }).in("organization_id", ids).eq("extraction_review_status", "pending"),
    supabase.from("shipment_discrepancies").select("id,shipment_id,title,description,field_key,severity,rule_code,observed_values,source_document_ids,status", { count: "exact" }).in("organization_id", ids).eq("status", "open").order("created_at", { ascending: false }).limit(30)
  ]);
  if (shipments.error || docs.error || pending.error || discrepancies.error) throw new Error("Workspace records could not be loaded. Check your access and try again.");
  return {
    workspaceName: orgs?.[0]?.name ?? "Workspace",
    shipmentCount: shipments.count ?? shipments.data?.length ?? 0,
    documentCount: docs.count ?? docs.data?.length ?? 0,
    pendingCount: pending.count ?? 0,
    discrepancyCount: discrepancies.count ?? 0,
    documents: (docs.data ?? []).map(row => ({
      id: row.id, shipment_id: row.shipment_id, document_type: row.document_type, file_name: row.file_name, extraction_review_status: row.extraction_review_status,
      missing_fields: row.missing_fields, processing_error: row.processing_error,
      extracted_data: (() => {
        const data = row.extracted_data && typeof row.extracted_data === "object" && !Array.isArray(row.extracted_data) ? row.extracted_data as Record<string, unknown> : {};
        return { shipment_reference: data.shipment_reference ?? null, bill_of_lading_number: data.bill_of_lading_number ?? null, air_waybill_number: data.air_waybill_number ?? null, container_numbers: Array.isArray(data.container_numbers) ? data.container_numbers.filter((value): value is string => typeof value === "string").slice(0, 30) : [], gross_weight: data.gross_weight ?? null, weight_unit: data.weight_unit ?? null, net_weight: data.net_weight ?? null, net_weight_unit: data.net_weight_unit ?? data.weight_unit ?? null, incoterms: data.incoterms ?? null, freight_payment_terms: data.freight_payment_terms ?? null, origin_unlocode: data.origin_unlocode ?? null, destination_unlocode: data.destination_unlocode ?? null };
      })()
    })),
    shipments: shipments.data ?? [],
    discrepancies: discrepancies.data ?? []
  };
}

function languageInstruction(language: string) {
  return "Reply in " + (LANGUAGE_NAMES[language] ?? "English")
    + " for every answer, explanation and correction draft. Keep names, container IDs, AWB numbers, amounts, dates and technical codes exactly as supplied. Do not switch languages unless the user asks.";
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) {
    return NextResponse.json(
      { error: "Sign in to use Kyrqen Helper." },
      { status: 401, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  let body: {
    prompt?: unknown;
    messages?: unknown;
    language?: unknown;
    includeWorkspaceContext?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Send a valid question." }, { status: 400 });
  }

  const raw = Array.isArray(body.messages)
    ? body.messages
    : typeof body.prompt === "string"
      ? [{ role: "user", content: body.prompt }]
      : [];

  if (!raw.length || raw.length > 20) {
    return NextResponse.json({ error: "Send between 1 and 20 chat messages." }, { status: 400 });
  }

  const messages: ChatMessage[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") {
      return NextResponse.json({ error: "A chat message is not valid." }, { status: 400 });
    }
    const row = item as Record<string, unknown>;
    if (
      (row.role !== "user" && row.role !== "assistant")
      || typeof row.content !== "string"
      || row.content.length > 4000
    ) {
      return NextResponse.json(
        { error: "Each message must have a valid role and no more than 4,000 characters." },
        { status: 400 }
      );
    }
    messages.push({ role: row.role, content: row.content });
  }

  const latest = [...messages].reverse().find(row => row.role === "user");
  if (!latest?.content.trim()) {
    return NextResponse.json({ error: "Type a question first." }, { status: 400 });
  }

  const language = typeof body.language === "string"
    && ["en", "ms", "zh", "es"].includes(body.language)
    ? body.language
    : "en";
  const includeWorkspaceContext = body.includeWorkspaceContext !== false;

  let workspace: WorkspaceSnapshot;
  try {
    workspace = includeWorkspaceContext ? await loadWorkspace(supabase) : EMPTY_WORKSPACE;
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Workspace data is unavailable." },
      { status: 503, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  const toolPrompt = messages
    .filter(message => message.role === "user")
    .map(message => message.content)
    .join("\n");
  const tools = runKyrqenAgentTools(toolPrompt || latest.content, workspace, language);
  const workspaceSummary = includeWorkspaceContext
    ? {
        workspaceName: workspace.workspaceName,
        shipmentCount: workspace.shipmentCount,
        documentCount: workspace.documentCount,
        pendingCount: workspace.pendingCount,
        discrepancyCount: workspace.discrepancyCount,
        documents: workspace.documents.slice(0, 12),
        shipments: workspace.shipments.slice(0, 20),
        discrepancies: workspace.discrepancies.slice(0, 20)
      }
    : EMPTY_WORKSPACE;

  const fallback = () => jsonNoStore({
    fallbackToBrowserAI: true,
    toolFacts: tools.verifiedFacts,
    workspaceSummary,
    badges: tools.badges,
    localSummary: tools.localSummary
  });

  const baseUrl = process.env.LLM_BASE_URL?.trim().replace(/\/+$/, "");
  if (!baseUrl) return fallback();

  const endpoint = /\/chat\/completions$/i.test(baseUrl)
    ? baseUrl
    : baseUrl + "/chat/completions";

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.LLM_API_KEY ? { Authorization: "Bearer " + process.env.LLM_API_KEY } : {})
      },
      body: JSON.stringify({
        model: process.env.LLM_MODEL?.trim() || "default",
        stream: false,
        temperature: 0.2,
        max_tokens: 900,
        messages: [
          {
            role: "system",
            content: SYSTEM_PROMPT
              + "\n\n" + languageInstruction(language)
              + "\n\nVERIFIED_TOOL_FACTS:\n" + JSON.stringify(tools.verifiedFacts)
              + "\n\nWORKSPACE_CONTEXT:\n" + JSON.stringify(workspaceSummary)
          },
          ...messages
        ]
      }),
      signal: AbortSignal.timeout(20000),
      cache: "no-store"
    });

    if (!response.ok) return fallback();

    const payload = await response.json() as {
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    const rawContent = payload.choices?.[0]?.message?.content;
    const content = typeof rawContent === "string"
      ? rawContent.trim()
      : Array.isArray(rawContent)
        ? rawContent.map(part => {
            if (!part || typeof part !== "object") return "";
            const item = part as { text?: unknown };
            return typeof item.text === "string" ? item.text : "";
          }).join("").trim()
        : "";

    if (!content) return fallback();

    return NextResponse.json({
      content,
      source: "Configured server",
      badges: tools.badges,
      toolFacts: tools.verifiedFacts
    }, {
      status: 200,
      headers: { "Cache-Control": "private, no-store" }
    });
  } catch {
    return fallback();
  }
}
