import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { validateISO6346ContainerNumber } from "@/lib/compliance/iso6346";
import { validateIataAirWaybillNumber } from "@/lib/compliance/tradeValidator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type WorkspaceDoc = { file_name: string; extraction_review_status: string; missing_fields: string[]; processing_error: string | null; extracted_data: Record<string, unknown> | null };

function deterministicAnswer(prompt: string, docs: WorkspaceDoc[], totals: { shipments: number; documents: number; pending: number }) {
  const containers = prompt.toUpperCase().match(/\b[A-Z]{3}[UJZ][0-9]{7}\b/g) ?? [];
  const awbs = prompt.match(/\b[0-9]{3}-?[0-9]{8}\b/g) ?? [];
  if (containers.length) return containers.map(value => {
    const result = validateISO6346ContainerNumber(value);
    return result.formatValid ? value + ": " + (result.valid ? "check digit matches" : "check digit does not match") + ". Supplied digit " + result.suppliedCheckDigit + "; expected digit " + result.calculatedCheckDigit + ". This does not confirm that the container is registered." : value + ": format needs a manual check.";
  }).join("\n");
  if (awbs.length) return awbs.map(value => {
    const result = validateIataAirWaybillNumber(value);
    return result.formatValid ? value + ": " + (result.valid ? "Mod-7 check digit matches" : "Mod-7 check digit does not match") + ". Supplied digit " + result.suppliedCheckDigit + "; expected digit " + result.expectedCheckDigit + "." : value + ": format needs a manual check.";
  }).join("\n");
  const weightMatch = prompt.match(/gross(?:\\s+weight)?\\s*[:=]?\\s*([\\d,.]+)\\s*(kg|kgs|lb|lbs|mt|t|tonnes?)\\b[\\s,;|\\/-]{0,24}net(?:\\s+weight)?\\s*[:=]?\\s*([\\d,.]+)\\s*(kg|kgs|lb|lbs|mt|t|tonnes?)\\b/i);
  if (weightMatch) {
    const toKg = (value: number, unit: string) => /^(lb|lbs)$/i.test(unit) ? value * 0.45359237 : /^(mt|t|tonne|tonnes)$/i.test(unit) ? value * 1000 : value;
    const gross = toKg(Number(weightMatch[1].replace(/,/g, "")), weightMatch[2]);
    const net = toKg(Number(weightMatch[3].replace(/,/g, "")), weightMatch[4]);
    if (Number.isFinite(gross) && Number.isFinite(net)) return "Gross weight: " + gross.toLocaleString("en-US", { maximumFractionDigits: 3 }) + " kg. Net weight: " + net.toLocaleString("en-US", { maximumFractionDigits: 3 }) + " kg. " + (net > gross ? "Review needed: net weight is greater than gross weight by " + (net - gross).toLocaleString("en-US", { maximumFractionDigits: 3 }) + " kg." : "Net weight does not exceed gross weight. Check both values against the source files.");
  }
  const lower = prompt.toLowerCase();
  if (/pending|flag|review|mistake|fail/.test(lower)) {
    const rows = docs.filter(d => d.extraction_review_status === "pending").slice(0, 5);
    return "Your workspace has " + totals.pending + " file(s) waiting for review. " + (rows.length ? rows.map(d => d.file_name + ": " + (d.missing_fields?.join(", ") || d.processing_error || "check the source details") + ".").join(" ") : "No pending file is in the latest list.") + " Check the original PDF before approving.";
  }
  if (/fob|cif|incoterm/.test(lower)) return "FOB means the seller delivers the goods on board the vessel at the named port of shipment. Under CIF, the seller also arranges and pays the cost and insurance to the named destination port. Risk usually passes to the buyer when goods are on board in both cases. Check the exact rule, named port and contract year.";
  if (/weight|gross|net|vgm/.test(lower)) return "I can compare weights when you provide the values and units, for example: gross 12,400 kg, net 11,900 kg, VGM 15,200 kg. I will convert them to kilograms first. I will not fill in missing values.";
  if (/whatsapp|wechat|message|supplier/.test(lower)) return "I can draft a short correction note from the latest pending file. Check the file name and flagged fields first. The note is a draft only and is not sent.";
  return "I checked the latest workspace snapshot: " + totals.shipments + " shipment(s), " + totals.documents + " document(s), and " + totals.pending + " waiting for review. Ask about a listed file, paste a full container or Master AWB number, or provide weight values with units. I will show the checks I can confirm and mark anything else for manual review.";
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Sign in to use Kyrqen Helper." }, { status: 401 });
  let body: { prompt?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Send a valid question." }, { status: 400 }); }
  const prompt = typeof body.prompt === "string" ? body.prompt.trim().slice(0, 2000) : "";
  if (!prompt) return NextResponse.json({ error: "Type a question first." }, { status: 400 });
  const { data: orgs } = await supabase.from("organizations").select("id, name").order("created_at", { ascending: true }).limit(10);
  const ids = (orgs ?? []).map(o => o.id);
  let docs: WorkspaceDoc[] = [];
  let shipments = 0;
  if (ids.length) {
    const [d, sh] = await Promise.all([
      supabase.from("documents").select("file_name, extraction_review_status, missing_fields, processing_error, extracted_data").in("organization_id", ids).order("created_at", { ascending: false }).limit(30),
      supabase.from("shipments").select("id", { count: "exact", head: true }).in("organization_id", ids)
    ]);
    docs = (d.data ?? []) as WorkspaceDoc[];
    shipments = sh.count ?? 0;
  }
  const pending = docs.filter(d => d.extraction_review_status === "pending").length;
  const local = deterministicAnswer(prompt, docs, { shipments, documents: docs.length, pending });
  const key = process.env.GROQ_API_KEY;
  const openRouterKey = process.env.OPENROUTER_API_KEY;
  const providerUrl = key ? "https://api.groq.com/openai/v1/chat/completions" : openRouterKey ? "https://openrouter.ai/api/v1/chat/completions" : "";
  const providerKey = key || openRouterKey;
  if (!providerUrl || !providerKey) {
    try {
      const response = await fetch("https://text.pollinations.ai/openai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "openai",
          temperature: 0.2,
          max_tokens: 550,
          messages: [
            { role: "system", content: "You are Kyrqen Helper, a practical freight document assistant. Answer the exact question in simple everyday English. Never use corporate buzzwords, em dashes or en dashes. Use VERIFIED_TOOL_FACTS and WORKSPACE_CONTEXT. Never invent shipment numbers. If a detail is missing, say so. Keep final approval with the human operator." },
            { role: "user", content: "QUESTION: " + prompt + "\n\nVERIFIED_TOOL_FACTS: " + local + "\n\nWORKSPACE_CONTEXT: " + JSON.stringify({ workspace: orgs?.map(o => o.name), shipments, documents: docs.map(d => ({ file_name: d.file_name, status: d.extraction_review_status, missing_fields: d.missing_fields, extracted_data: d.extracted_data })), pending }) }
          ]
        }),
        signal: AbortSignal.timeout(10000)
      });
      if (!response.ok) throw new Error("Free text service unavailable");
      const result = await response.json();
      const answer = result.choices?.[0]?.message?.content;
      if (typeof answer !== "string" || !answer.trim()) throw new Error("Empty answer");
      return NextResponse.json({ answer: answer.trim(), source: "free-provider" }, { headers: { "Cache-Control": "private, no-store" } });
    } catch {
      return NextResponse.json({ answer: local + "\n\nI could not reach a free AI service, so this reply uses local checks only. Ask a more specific question or try again later.", source: "local-rules" }, { headers: { "Cache-Control": "private, no-store" } });
    }
  }
  try {
    const response = await fetch(providerUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + providerKey },
      body: JSON.stringify({
        model: key ? "llama-3.1-8b-instant" : "meta-llama/llama-3.3-70b-instruct:free",
        temperature: 0.1,
        max_tokens: 500,
        messages: [
          { role: "system", content: "You are Kyrqen Helper. Answer the user's exact question directly in simple everyday English. Never use corporate buzzwords, em dashes or en dashes. Use the user's actual workspace files and numbers when relevant. Never invent facts. Deterministic freight checks supplied in the user context are authoritative. Keep human review and approval with the operator." },
          { role: "user", content: "Question: " + prompt + "\n\nVerified local check result: " + local + "\n\nWorkspace: " + JSON.stringify({ workspace: orgs?.map(o => o.name), shipments, documents: docs.map(d => ({ file_name: d.file_name, status: d.extraction_review_status, missing_fields: d.missing_fields, extracted_data: d.extracted_data })), pending }) }
        ]
      }),
      signal: AbortSignal.timeout(12000)
    });
    if (!response.ok) throw new Error("Provider unavailable");
    const result = await response.json();
    const answer = result.choices?.[0]?.message?.content;
    if (typeof answer !== "string" || !answer.trim()) throw new Error("Empty answer");
    return NextResponse.json({ answer: answer.trim(), source: "configured-provider" });
  } catch {
    return NextResponse.json({ answer: local, source: "local-rules", note: "The local checks answered this question because the optional text service was unavailable." });
  }
}
