import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const RequestSchema = z.object({
  organization_id: z.string().uuid(),
  document_id: z.string().uuid().nullable().optional(),
  items: z.array(z.object({
    description: z.string().trim().min(4).max(500),
    country_of_origin: z.string().trim().max(100).nullable().optional()
  }).strict()).max(20).default([]),
  incoterms: z.string().trim().max(80).nullable().optional(),
  gross_weight_kg: z.number().finite().positive().nullable().optional(),
  net_weight_kg: z.number().finite().positive().nullable().optional()
}).strict().superRefine((value, context) => {
  if (!value.document_id && value.items.length === 0) {
    context.addIssue({
      code: "custom",
      path: ["items"],
      message: "Select an invoice or packing list, or provide goods descriptions."
    });
  }
});

const ResultSchema = z.object({
  items: z.array(z.object({
    description: z.string(),
    hs_code: z.string().nullable(),
    estimated_confidence: z.number().min(0).max(1).nullable(),
    rationale: z.string().max(1200)
  }).strict())
}).strict();

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}

function parseModelJson(value: string): unknown {
  const cleaned = value.trim().replace(/^\x60{3}(?:json)?\s*/i, "").replace(/\s*\x60{3}$/i, "");
  try { return JSON.parse(cleaned); }
  catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("The classifier did not return valid JSON.");
    return JSON.parse(cleaned.slice(start, end + 1));
  }
}

function providerMessage(payload: unknown) {
  if (!payload || typeof payload !== "object") return "Provider returned an error.";
  const error = (payload as { error?: { message?: unknown } | string }).error;
  if (typeof error === "string") return error.slice(0, 240);
  if (error && typeof error === "object" && typeof error.message === "string") return error.message.slice(0, 240);
  return "Provider returned an error.";
}

async function requestClassification(
  items: Array<{ description: string; country_of_origin?: string | null }>,
  providers: Array<{ name: "groq" | "openrouter"; key: string; model: string; endpoint: string }>
) {
  const errors: string[] = [];
  for (const provider of providers) {
    try {
      const response = await fetch(provider.endpoint, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + provider.key,
          "Content-Type": "application/json",
          ...(provider.name === "openrouter"
            ? { "HTTP-Referer": "https://kryqen.vercel.app", "X-Title": "Kyrqen" }
            : {})
        },
        body: JSON.stringify({
          model: provider.model,
          messages: [
            {
              role: "system",
              content: [
                "You are a trade-document HS-code screening assistant.",
                "Suggest only a six-digit Harmonized System code at the international HS level.",
                "Do not invent certainty. If the item description is too broad or important composition/use details are missing, return hs_code null and explain what details are needed.",
                "Do not extend a six-digit code to a national tariff code.",
                "The suggested code is advisory and must be confirmed by a qualified customs professional against the importing country's current tariff schedule.",
                "Return one JSON object with an items array, in the same order as the input."
              ].join(" ")
            },
            {
              role: "user",
              content: JSON.stringify({
                task: "Classify the following goods descriptions at six-digit HS level.",
                goods: items,
                required_fields: {
                  hs_code: "six digits or null when uncertain",
                  estimated_confidence: "model self-assessment from 0 to 1, not a calibrated probability",
                  rationale: "brief explanation plus missing facts affecting classification"
                }
              })
            }
          ],
          response_format: { type: "json_object" },
          temperature: 0,
          max_tokens: 4500
        }),
        signal: AbortSignal.timeout(22_000),
        cache: "no-store"
      });
      const payload = await response.json().catch(() => null) as {
        choices?: Array<{ message?: { content?: string | null } }>;
      } | null;
      if (!response.ok) throw new Error(provider.name + " HTTP " + response.status + ": " + providerMessage(payload));
      const raw = payload?.choices?.[0]?.message?.content;
      if (!raw) throw new Error(provider.name + " returned an empty classification.");
      const validated = ResultSchema.safeParse(parseModelJson(raw));
      if (!validated.success) throw new Error(provider.name + " returned an invalid item classification shape.");

      const normalized = validated.data.items.slice(0, items.length).map((item, index) => ({
        description: items[index].description,
        hs_code: item.hs_code && /^\d{6}$/.test(item.hs_code) ? item.hs_code : null,
        estimated_confidence: item.hs_code && /^\d{6}$/.test(item.hs_code)
          ? item.estimated_confidence : null,
        rationale: item.rationale
      }));
      while (normalized.length < items.length) {
        normalized.push({
          description: items[normalized.length].description,
          hs_code: null,
          estimated_confidence: null,
          rationale: "No reliable suggestion was returned. Obtain a more detailed goods description."
        });
      }
      return { results: normalized, provider: provider.name };
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown provider error";
      errors.push(message);
      console.warn("[Kyrqen] HS classifier provider failed:", message);
    }
  }
  throw new Error(errors.join(" | ") || "No classification provider is configured.");
}

export async function POST(request: Request) {
  if (request.headers.get("x-kyrqen-request") !== "1") return json({ error: "Request verification failed." }, 403);
  const origin = request.headers.get("origin");
  const appOrigin = process.env.NEXT_PUBLIC_APP_URL;
  if (origin && appOrigin) {
    try {
      if (new URL(origin).origin !== new URL(appOrigin).origin) return json({ error: "Cross-origin requests are not accepted." }, 403);
    } catch { return json({ error: "Invalid request origin." }, 403); }
  }

  let raw: unknown;
  try { raw = await request.json(); }
  catch { return json({ error: "Expected a JSON request." }, 400); }
  const parsed = RequestSchema.safeParse(raw);
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Invalid classification input." }, 400);

  const input = parsed.data;
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return json({ error: "Authentication required." }, 401);

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", input.organization_id)
    .eq("user_id", authData.user.id)
    .maybeSingle();
  if (membershipError) return json({ error: "Unable to verify workspace membership." }, 500);
  if (!membership) return json({ error: "You are not a member of this workspace." }, 403);

  let classificationItems = input.items;
  let sourceDocument: { id: string; file_name: string; document_type: string } | null = null;
  let sourceExtractedData: Record<string, unknown> = {};
  if (input.document_id) {
    const { data: document, error: documentError } = await supabase
      .from("documents")
      .select("id, file_name, document_type, extracted_data")
      .eq("organization_id", input.organization_id)
      .eq("id", input.document_id)
      .maybeSingle();
    if (documentError) return json({ error: "Unable to load the selected source document." }, 500);
    if (!document) return json({ error: "The source document does not belong to this workspace." }, 404);
    if (!["commercial_invoice", "packing_list"].includes(document.document_type)) {
      return json({ error: "HS screening can use only a commercial invoice or packing list." }, 422);
    }

    const extracted = document.extracted_data && typeof document.extracted_data === "object" && !Array.isArray(document.extracted_data)
      ? document.extracted_data as Record<string, unknown>
      : {};
    sourceExtractedData = extracted;
    const goodsItems = Array.isArray(extracted.goods_items) ? extracted.goods_items : [];
    const fromDocument = goodsItems.flatMap((candidate) => {
      if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return [];
      const item = candidate as Record<string, unknown>;
      const description = typeof item.description === "string" ? item.description.trim() : "";
      if (description.length < 4 || description.length > 500) return [];
      const country = typeof item.country_of_origin === "string" && item.country_of_origin.trim()
        ? item.country_of_origin.trim()
        : typeof extracted.country_of_origin === "string" ? extracted.country_of_origin : null;
      return [{ description, country_of_origin: country }];
    });
    if (fromDocument.length > 0) {
      classificationItems = fromDocument.slice(0, 20);
    } else if (typeof extracted.cargo_description === "string" && extracted.cargo_description.trim().length >= 4) {
      classificationItems = [{
        description: extracted.cargo_description.trim().slice(0, 500),
        country_of_origin: typeof extracted.country_of_origin === "string" ? extracted.country_of_origin : null
      }];
    } else if (input.items.length > 0) {
      classificationItems = input.items;
    } else {
      return json({
        error: "No usable goods descriptions were extracted from this document. Recheck the document draft or enter the goods descriptions manually."
      }, 422);
    }
    sourceDocument = {
      id: document.id,
      file_name: document.file_name,
      document_type: document.document_type
    };
  }

  const providers: Array<{ name: "groq" | "openrouter"; key: string; model: string; endpoint: string }> = [];
  const groqKey = process.env.GROQ_API_KEY?.trim();
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  if (groqKey) providers.push({
    name: "groq",
    key: groqKey,
    model: "qwen/qwen3.8-27b",
    endpoint: "https://api.groq.com/openai/v1/chat/completions"
  });
  if (openRouterKey) providers.push({
    name: "openrouter",
    key: openRouterKey,
    model: "openrouter/free",
    endpoint: "https://openrouter.ai/api/v1/chat/completions"
  });
  if (!providers.length) {
    return json({ error: "Set GROQ_API_KEY or OPENROUTER_API_KEY to enable HS-code suggestions." }, 503);
  }

  const flags: Array<{ code: string; severity: "review" | "warning"; message: string }> = [];
  const sourceNumber = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
  const effectiveIncoterms = input.incoterms?.trim()
    || (typeof sourceExtractedData.incoterms === "string" ? sourceExtractedData.incoterms.trim() : "");
  const effectiveGrossWeight = input.gross_weight_kg ?? sourceNumber(sourceExtractedData.gross_weight_kg);
  const effectiveNetWeight = input.net_weight_kg ?? sourceNumber(sourceExtractedData.net_weight_kg);
  if (classificationItems.some((item) => !item.country_of_origin?.trim())) {
    flags.push({ code: "country_of_origin_missing", severity: "review", message: "Country of origin is missing for one or more goods items." });
  }
  if (!effectiveIncoterms) {
    flags.push({ code: "incoterms_missing", severity: "warning", message: "Incoterms are not present. Confirm the agreed delivery term and named place." });
  }
  if (effectiveGrossWeight == null) {
    flags.push({ code: "gross_weight_missing", severity: "warning", message: "Gross weight is missing." });
  }
  if (effectiveNetWeight == null) {
    flags.push({ code: "net_weight_missing", severity: "warning", message: "Net weight is missing." });
  }
  if (
    effectiveGrossWeight != null &&
    effectiveNetWeight != null &&
    effectiveNetWeight > effectiveGrossWeight
  ) {
    flags.push({ code: "net_weight_exceeds_gross", severity: "review", message: "Net weight exceeds gross weight. Verify the source document." });
  }
  if (classificationItems.some((item) => /\b(?:lithium|battery|batteries|aerosol|flammable|corrosive|dangerous goods|hazardous)\b/i.test(item.description))) {
    flags.push({ code: "dangerous_goods_screening", severity: "review", message: "The goods description may require dangerous-goods screening under the carrier and transport mode rules. This flag is not a regulatory classification." });
  }

  try {
    const classified = await requestClassification(classificationItems, providers);
    return json({
      success: true,
      provider: classified.provider,
      source_document_id: sourceDocument?.id ?? null,
      source_file_name: sourceDocument?.file_name ?? null,
      items: classified.results,
      compliance_flags: flags,
      disclaimer: "HS suggestions are preliminary screening only. Model confidence is self-reported and not calibrated. Confirm the correct national tariff code, product composition, function, origin and import-country rules with a qualified customs professional before declaration."
    });
  } catch (error) {
    console.error("[Kyrqen] HS classification failed:", error instanceof Error ? error.message : "unknown error");
    return json({ error: "The HS classifier could not complete this request. Verify the goods description and try again." }, 502);
  }
}
