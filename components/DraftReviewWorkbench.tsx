"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import HelpTip from "@/components/HelpTip";
import {
  recordScannedPageReviewAction,
  reviewDocumentAction,
  saveDraftDocumentAction
} from "@/app/actions";
import { validateIso6346Container } from "@/src/lib/freight-validation";
import { runShipmentDiscrepancyAudit } from "@/lib/compliance/discrepancyEngine";
import { validateIataAirWaybillNumber } from "@/lib/compliance/tradeValidator";
import SourcePdfViewer from "@/components/SourcePdfViewer";
import ShipmentComparisonMatrix from "@/components/ShipmentComparisonMatrix";
import { runCustomsPreflight } from "@/lib/intelligence/customs-preflight";
import { buildTradeValidationInput } from "@/lib/compliance/tradeValidationAdapter";
import { validateTradeRecord } from "@/lib/compliance/tradeValidator";

export type DraftEvidence = {
  source_line?: string;
  raw_snippet?: string | null;
  matched_label?: string;
  line_number?: number;
  page_number?: number | null;
  bounding_box?: { x: number; y: number; width: number; height: number } | null;
  confidence_score?: number | null;
  source_document_id?: string;
  original_ai_value?: unknown;
  human_corrected_value?: unknown;
};

export type DraftPacketDocument = {
  id: string;
  fileName: string;
  contentType: string;
  fileSize: number;
  sha256: string;
  documentType: string;
  processingStatus: string;
  reviewStatus: string;
  scanReviewedAt: string | null;
  scanReview¶»§q«^