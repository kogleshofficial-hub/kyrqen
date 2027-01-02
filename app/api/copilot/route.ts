import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { runKyrqenAgentTools, type WorkspaceSnapshot } from "@/lib/kyrqen-agent-tools";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
type ChatMessage = { role: "user" | "assistant"; content: string };
type Provider = { name: string; url: string; key?: string; model: string };

const SYSTEM_PROMPT = [
  "You are Kyrqen Helper, an intelligent freight and trade assistant built into Kyrqen.",
  "Answer any question clearly, helpfully and naturally in simple everyday English. If a question is not about freight, answer it normally instead of forcing it into a shipping topic.",
  "Remember the full conversation history. Treat follow-up requests such as translation, shortening, reformatting, corrections and what-if questions as part of the same conversation. Keep the meaning and facts from earlier messages.",
  "When the user asks about uploaded files, container numbers, Air Waybills, weights or shipping rules, use exact values from WORKSPACE_CONTEXT and VERIFIED_TOOL_FACTS.",
  "Never guess a check digit, weight, shipment reference, document field, fee, port schedule or carrier rule. Clearly say when the workspace does not contain the requested fact.",
  "Format answers cleanly with short paragraphs, bold key terms, bullet lists and numbered steps where they help. Use fenced code blocks for copy-ready code or messages when useful.",
  "Write supplier, shipper and carrier messages in a polite, copy-ready way. Never claim a message was sent or a document was changed.",
  "Use plain everyday words. Do not use corporate buzzwords, em dashes or en dashes.",
  "Keep answers as short or as detailed as the user's request needs. Do not add a freight disclaimer to unrelated questions."
].join("\n");

function send(controller: ReadableStreamDefaultController<Uint8Array>, encoder: TextEncoder, data: unknown) {
  controller.enqueue(encoder.encode("data: " + JSON.stringify(data) + "\n\n"));
}
async function readProviderStream(response: Response, onToken: (token: string) => void) {
  if (!response.body) throw new Error("No response stream.");
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let buffer = "", count = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n"); buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      try {
        const payload = JSON.parse(data) as { choices?: Array<{ delta?: { content?: unknown } }> };
        const token = payload.choices?.[0]?.delta?.content;
        if (typeof token === "string" && token) { onToken(token); count += token.length; }
      } catch { /* Ignore non-data lines. */ }
    }
  }
  if (!count) throw new Error("Provider returned no text.");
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
function getProviders(): Provider[] {
  const result: Provider[] = [];
  if (process.env.GROQ_API_KEY) result.push({ name: "Groq", url: "https://api.groq.com/openai/v1/chat/completions", key: process.env.GROQ_API_KEY, model: "llama-3.3-70b-versatile" });
  if (process.env.OPENROUTER_API_KEY) result.push({ name: "OpenRouter", url: "https://openrouter.ai/api/v1/chat/completions", key: process.env.OPENROUTER_API_KEY, model: "meta-llama/llama-3.3-70b-instruct:free" });
  result.push({ name: "Pollinations", url: "https://text.pollinations.ai/openai", model: "openai" });
  return result;
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Sign in to use Kyrqen Helper." }, { status: 401, headers: { "Cache-Control": "private, no-store" } });
  let body: { prompt?: unknown; messages?: unknown; language?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Send a valid question." }, { status: 400 }); }
  const raw = Array.isArray(body.messages) ? body.messages : typeof body.prompt === "string" ? [{ role: "user", content: body.prompt }] : [];
  if (!raw.length || raw.length > 20) return NextResponse.json({ error: "Send between 1 and 20 chat messages." }, { status: 400 });
  const messages: ChatMessage[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return NextResponse.json({ error: "A chat message is not valid." }, { status: 400 });
    const row = item as Record<string, unknown>;
    if ((row.role !== "user" && row.role !== "assistant") || typeof row.content !== "string" || row.content.length > 4000) return NextResponse.json({ error: "Each message must have a valid role and no more than 4,000 characters." }, { status: 400 });
    messages.push({ role: row.role, content: row.content });
  }
  const latest = [...messages].reverse().find(row => row.role === "user");
  if (!latest?.content.trim()) return NextResponse.json({ error: "Type a question first." }, { status: 400 });
  const language = typeof body.language === "string" && ["en", "ms", "zh", "es"].includes(body.language) ? body.language : "en";
  let workspace: WorkspaceSnapshot;
  try { workspace = await loadWorkspace(supabase); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Workspace data is unavailable." }, { status: 503 }); }
  const toolPrompt = messages.filter(message => message.role === "user").map(message => message.content).join("\n");
  const tools = runKyrqenAgentTools(toolPrompt || latest.content, workspace, language);
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (data: unknown) => {
        if (request.signal.aborted) return;
        try { send(controller, encoder, data); } catch { /* The browser may have closed the stream. */ }
      };
      const providers = getProviders();
      const keyProviders = providers.filter(provider => provider.name === "Groq" || provider.name === "OpenRouter");
      const missingBothKeys = !process.env.GROQ_API_KEY && !process.env.OPENROUTER_API_KEY;
      const adminHint = "AI provider key not configured or expired. Add GROQ_API_KEY in Vercel Environment Variables and redeploy.";
      emit({
        type: "meta",
        badges: tools.badges,
        workspace: { name: workspace.workspaceName, documents: workspace.documentCount, pending: workspace.pendingCount },
        ...(missingBothKeys ? { adminHint } : {})
      });
      let completed = false;
      const keyAuthFailures = new Set<string>();
      for (const provider of providers) {
        let emitted = false;
        try {
          const response = await fetch(provider.url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(provider.key ? { Authorization: "Bearer " + provider.key } : {}),
              ...(provider.name === "OpenRouter" ? { "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL ?? "https://kyrqenpro.vercel.app", "X-Title": "Kyrqen Helper" } : {})
            },
            body: JSON.stringify({
              model: provider.model, stream: true, temperature: 0.2, max_tokens: 900,
              messages: [
                { role: "system", content: SYSTEM_PROMPT + "\n\nVERIFIED_TOOL_FACTS:\n" + JSON.stringify(tools.verifiedFacts) + "\n\nWORKSPACE_CONTEXT:\n" + JSON.stringify(workspace) },
                ...messages
              ]
            }),
            signal: AbortSignal.any([request.signal, AbortSignal.timeout(provider.name === "Pollinations" ? 18000 : 14000)])
          });
          if (!response.ok) {
            if ((provider.name === "Groq" || provider.name === "OpenRouter") && (response.status === 401 || response.status === 403)) {
              keyAuthFailures.add(provider.name);
            }
            throw new Error(provider.name + " HTTP " + response.status);
          }
          await readProviderStream(response, token => { emitted = true; emit( { type: "token", token }); });
          emit( { type: "done", source: provider.name, verifiedFacts: tools.verifiedFacts });
          completed = true; break;
        } catch {
          if (request.signal.aborted) { completed = true; break; }

          if (emitted) {
            emit( { type: "token", token: "\n\nThe text service stopped early. Check the source records before acting." });
            emit( { type: "done", source: provider.name + " interrupted", verifiedFacts: tools.verifiedFacts });
            completed = true; break;
          }
          emit( { type: "provider", name: provider.name, status: "unavailable" });
        }
      }
      if (keyProviders.length > 0 && keyAuthFailures.size === keyProviders.length) {
        emit({ type: "diagnostic", message: adminHint });
      }
      if (!request.signal.aborted && !completed) {
        const fallback = "I could not reach a text model, so I will not label this as an AI answer. Here are the checks I can confirm from your question and workspace:\n\n" + tools.localSummary + "\n\nCheck the source file before approving or changing a shipment record.";
        for (const part of fallback.match(/.{1,42}(?:\s|$)|.{1,42}/g) ?? [fallback]) emit( { type: "token", token: part });
        emit( { type: "done", source: "verified-local-tools", verifiedFacts: tools.verifiedFacts });
      }
      if (!request.signal.aborted) { try { controller.close(); } catch { /* The browser closed the stream. */ } }
    }
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" } });
}
