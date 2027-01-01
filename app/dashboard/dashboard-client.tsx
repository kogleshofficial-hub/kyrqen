"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { linkSupportingDocumentAction, reviewDocumentAction } from "@/app/actions";
import { runBrowserPdfOcr } from "@/lib/extraction/browserOcr";
import HelpTip from "@/components/HelpTip";

type Organization = { id: string; name: string; slug: string };
type Shipment = {
  id: string;
  organization_id: string;
  reference: string | null;
  tracking_number: string | null;
  carrier: string | null;
  origin_port: string | null;
  destination_port: string | null;
  status: string;
  created_at: string;
};
type DocumentRecord = {
  id: string;
  organization_id: string;
  shipment_id: string | null;
  document_type: string;
  processing_status: string;
  extraction_review_status: string;
  approved_at: string | null;
  file_name: string;
  file_size: number;
  missing_fields: string[];
  processing_error: string | null;
  extracted_data: Record<string, unknown> | null;
  field_evidence: Record<string, FieldEvidence> | null;
  created_at: string;
};
type Props = {
  organizations: Organization[];
  shipments: Shipment[];
  documents: DocumentRecord[];
  shipmentError: string | null;
  documentError: string | null;
  userId: string;
};

type ExtractionData = {
  document_type: string;
  classification_source: string;
  scanned_page_numbers?: number[];
  ocr_status?: "not_assessed" | "required_not_configured" | "completed" | "partial¶»§q«^