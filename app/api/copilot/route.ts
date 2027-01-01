import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { runKyrqenAgentTools, type KyrqenAgentWorkspace } from "@/lib/kyrqen-agent-tools";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type ChatMessage = { role: "user" | "assistant"; content: string };
type Provider = { name: string; url: string; model: string; key?: string };

function jsonError(error: string, status: number, toolBadges?: unknown[]) {
  return NextResponse.json({ error, toolsRun: true, toolBadges: toolBadges ?? [] }, {
    status,
    headers: { "Cache-Control": "private, no-store" }
  });
}

function safeExtractedData(value: unknown): Record<string, unknown> {
  const source = value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  const allowed = [
    "shipment_reference", "bill_of_lading_number", "house_bill_of_lading_number",
    "booking_reference", "tracking_number", "master_air_waybill_number",
    "air_waybill_number", "container_numbers", "gross_weight", "weight_unit",
    "net_weight", "net_weight_unit", "incoterms", "freight_payment_terms",
    "origin_port", "destination_port", "origin_unlocode", "destination_unlocode",
    "shipper", "consignee"
  ];
  return Object.fromEntries(allowed.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]));
}

async function loadWorkspace(): Promise<KyrqenAgentWorkspace> {
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) throw new Error("AUTH_REQUIRED");

  const { data: organizations, error: orgError } = await supabase
    .from("organizations")
    .select("id, name")
    .order("created_at", { ascending: true })
    .limit(20);
  if (orgError) throw new Error("WORKSPACE_READ_FAILED");

  const ids = (organizations ?? []).map((row) => row.id);
  if (!ids.length) {
    return {
      workspaceName: "Workspace", shipmentCount: 0, documentCount: 0,
      pendingCount: 0, discrepancyCount: 0, documents: [], shipments: [], discrepancies: []
    };
  }

  const [shipmentsResult, documentsResult, pendingResult, discrepancyResult] = await Promise.all([
    supabase.from("shipments")
      .select("id, reference, tracking_number, origin_port, destination_port, container_numbers", { count: "exact" })
      .in("organization_id", ids)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.from("documents")
      .select("id, shipment_id, document_type, extraction_review_status, file_name, missing_fields, processing_error, extracted_data, created_at", { count: "exact" })
      .in("organization_id", ids)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.from("documents")
      .select("id", { count: "exact", head: true })
      .in("organization_id", ids)
      .eq("extraction_review_status", "pending"),
    supabase.from("shipment_discrepancies")
      .select("id, shipment_id, severity, status, field_key, rule_code", { count: "exact" })
      .in("organization_id", ids)
      .eq("status", "open")
      .order("created_at", { ascending: false })
      .limit(50)
  ]);

  if (shipmentsResult.error || documentsResult.error || pendingResult.error || discrepancyResult.error) {
    throw new Error("WORKSPACE_READ_FAILED");
  }

  const documents = (documentsResult.data ?? []).map((row) => ({
    id: row.id,
    shipment_id: row.shipment_id,
    file_name: row.file_name,
    document_type: row.document_type,
    extraction_review_status: row.extraction_review_status,
    missing_fields: Array.isArray(row.missing_fields) ? row.missing_fields.filter((item): item is string => typeof item === "string") : [],
    processing_error: row.processing_error,
    extracted_data: safeExtractedData(row.extracted_data)
  }));

  return {
    workspaceName: organizations?.[0]?.name ?? "Workspace",
    shipmentCount: shipmentsResult.count ?? shipmentsResult.data?.length ?? 0,
    documentCount: documentsResult.count ?? documents.length,
    pendingCount: pendingResult.count ?? 0,
    discrepancyCount: discrepancyResult.count ?? 0,
    documents,
    shipments: (shipmentsResult.data ?? []).map((row) => ({
      id: row.id,
      reference: row.reference,
      tracking_number: row.tracking_number,
      origin_port: row.origin_port,
      destination_port: row.destination_port,
      container_numbers: Array.isArray(row.container_numbers) ? row.container_numbers.filter((item): item is string => typeof item === "string") : []
    })),
    discrepancies: discrepancyResult.data ?? []
  };
}

function parseRequest(value: unknown): { messages: ChatMessage[]; language: string } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  if (!Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 20) return null;
  const messages: ChatMessage[] = [];
  for (const item of body.messages) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const message = item as Record<string, unknown>;
    if (message.role !== "user" && message.role !== "assistant") return null;
    if (typeof message.content !== "string" || !message.content.trim() || message.content.length > 4000) return null;
    messages.push({ role: message.role, content: message.content.trim() });
  }
  if (messages[messages.length - 1]?.role !== "user") return null;
  const language = typeof body.language === "string" && ["en", "ms", "zh", "es"].includes(body.language) ? body.language : "en";
  return { messages, language };
}

function getProviders(): Provider[] {
  const providers: Provider[] = [];
  if (process.env.GROQ_API_KEY) {
    providers.push({
      name: "Groq",
      url: "https://api.groq.com/openai/v1/chat/completions",
      model: "llama-3.3-70b-versatile",
      key: process.env.GROQ_API_KEY
    });
  }
  if (process.env.OPENROUTER_API_KEY) {
    providers.push({
      name: "OpenRouter",
      url: "https://openrouter.ai/api/v1/chat/completions",
      model: "meta-llama/llama-3.3-70b-instruct:free",
      key: process.env.OPENROUTER_API_KEY
    });
  }
  return providers;
}

function buildSystemPrompt(language: string, tools: ReturnType<typeof runKyrqenAgentTools>, workspace: KyrqenAgentWorkspace) {
  const languageRule = language === "ms" ? "Reply in Bahasa Melayu unless the user asks for another language."
    : language === "zh" ? "Reply in Chinese unless the user asks for another language."
      : language === "es" ? "Reply in Spanish unless the user asks for another language."
        : "Reply in English unless the user asks for another language.";
  return [
    "You are Kyrqen Helper, a practical freight document assistant inside Kyrqen.",
    "Answer the user's exact question directly using simple, everyday words.",
    "Never use corporate buzzwords. Never use em dashes or en dashes. Use short sentences.",
    "Always rely on VERIFIED_TOOL_FACTS for container check digits, Air Waybill Mod-7 math, weight conversions, document comparisons and the listed Incoterms facts. Do not redo or change those results.",
    "Always use the real files, flags and shipment references in WORKSPACE_CONTEXT when the user asks about their workspace. Never invent a filename, shipment number, port, container number or document status.",
    "If the user asks for a supplier, shipper or carrier message, write a clear, polite, copy-ready message in the requested language and format. Do not claim that a message was sent.",
    "If the context does not contain an answer, say what information is missing. Do not fill gaps with guesses.",
    "Keep the answer short enough for a shipping clerk to read quickly. Use headings or bullets when they help.",
    languageRule,
    "",
    "VERIFIED_TOOL_FACTS:",
    JSON.stringify(tools.facts),
    "",
    "WORKSPACE_CONTEXT:",
    JSON.stringify({
      workspaceName: workspace.workspaceName,
      shipmentCount: workspace.shipmentCount,
      documentCount: workspace.documentCount,
      pendingCount: workspace.pendingCount,
      discrepancyCount: workspace.discrepancyCount,
      documents: workspace.documents,
      shipments: workspace.shipments,
      discrepancies: workspace.discrepancies
    })
  ].join("\n");
}

function makeStream(providerName: string, upstream: Response, badges: unknown[]) {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(encoder.encode("event: meta\ndata: " + JSON.stringify({ provider: providerName, toolBadges: badges }) + "\n\n"));
      if (!upstream.body) {
        controller.enqueue(encoder.encode("event: error\ndata: " + JSON.stringify({ message: "The model did not return a stream." }) + "\n\n"));
        controller.close();
        return;
      }
      const reader = upstream.body.getReader();
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value) controller.enqueue(value);
        }
        controller.close();
      } catch {
        controller.enqueue(encoder.encode("event: error\ndata: " + JSON.stringify({ message: "The AI stream ended early. Please send your question again." }) + "\n\n"));
        controller.close();
      } finally {
        reader.releaseLock();
      }
    },
    cancel() {
      upstream.body?.cancel().catch(() => undefined);
    }
  });
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no"
    }
  });
}

export async function POST(request: Request) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonError("Send a valid chat message.", 400);
  }
  const parsed = parseRequest(rawBody);
  if (!parsed) return jsonError("Send between 1 and 20 messages. Each message must be under 4,000 characters.", 400);

  let workspace: KyrqenAgentWorkspace;
  try {
    workspace = await loadWorkspace();
  } catch (error) {
    if (error instanceof Error && error.message === "AUTH_REQUIRED") return jsonError("Sign in to use Kyrqen Helper.", 401);
    return jsonError("Your workspace could not be read. No answer was generated.", 503);
  }

  const latestQuestion = parsed.messages[parsed.messages.length - 1].content;
  const toolResult = runKyrqenAgentTools(latestQuestion, workspace);
  const system = buildSystemPrompt(parsed.language, toolResult, workspace);
  const messages = [
    { role: "system", content: system },
    ...parsed.messages.map((message) => ({ role: message.role, content: message.content }))
  ];

  const providers = getProviders();
  const failures: string[] = [];
  for (const provider of providers) {
    try {
      const connectionController = new AbortController();
      const connectionTimer = setTimeout(() => connectionController.abort(), 12000);
      const upstream = await fetch(provider.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(provider.key ? { Authorization: "Bearer " + provider.key } : {})
        },
        body: JSON.stringify({
          model: provider.model,
          stream: true,
          temperature: 0.2,
          max_tokens: 1000,
          messages
        }),
        signal: AbortSignal.any([request.signal, connectionController.signal])
      });
      clearTimeout(connectionTimer);
      if (!upstream.ok || !upstream.body) {
        failures.push(provider.name + " returned HTTP " + upstream.status);
        await upstream.body?.cancel().catch(() => undefined);
        continue;
      }
      return makeStream(provider.name, upstream, toolResult.badges);
    } catch {
      failures.push(provider.name + " could not be reached");
    }
  }

  const errorMessage = providers.length === 0
    ? "No hosted AI key is set. Turn on Local WebGPU in Kyrqen Helper, or add a free Groq or OpenRouter key. Freight checks ran, but no AI answer was made."
    : "The hosted AI services could not answer this question. Freight checks ran, but Kyrqen did not make up an AI reply. Turn on Local WebGPU or try again later.";
  return NextResponse.json({
    error: errorMessage,
    toolsRun: true,
    toolBadges: toolResult.badges,
    providerAttempts: failures
  }, {
    status: 503,
    headers: { "Cache-Control": "private, no-store" }
  });
}
