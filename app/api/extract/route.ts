import { createHash, randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { getSupabasePublicConfig } from "@/lib/supabase/config";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { parseFreightPdfDeterministically } from "@/lib/extraction/pdfFreightParser";
import { validateISO6346ContainerNumber } from "@/lib/compliance/iso6346";
import { validateIataAirWaybillNumber } from "@/lib/compliance/tradeValidator";
import type { OcrEvidencePage } from "@/lib/extraction/ocrEvidence";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BUCKET = "shipment-documents";
const MAX_FILE_BYTES = 4 * 1024 * 1024;
const MAX_OCR_PAYLOAD_BYTES = 240_000;
const MAX_UPLOADS_PER_MINUTE = 8;
const OcrWordSchema = z.object({
  str: z.string().min(1).max(2_000),
  x: z.number().finite().nonnegative().max(12_000),
  y: z.number().finite().nonnegative().max(12_000),
  width: z.number().finite().positive().max(12_000),
  height: z.number().finite().positive().max(12_000),
  confidence: z.number().finite().min(0).max(100),
  lineId: z.string().min(1).max(120),
  lineIndex: z.number().int().nonnegative().max(20_000),
  wordIndex: z.number().int().nonnegative().max(20_000),
  lineText: z.string().min(1).max(2_000)
}).strict();
const OcrPageSchema = z.object({
  page_number: z.number().int().min(1).max(40),
  width: z.number().finite().positi¶»§q«^