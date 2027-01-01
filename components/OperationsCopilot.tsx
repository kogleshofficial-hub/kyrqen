"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

type CopilotDocument = {
  id: string;
  file_name: string;
  document_type: string;
  processing_status: string;
  extraction_review_status: string;
  missing_fields: string[];
  processing_error: string | null;
  extracted_data: {
    shipment_reference: string | null;
    bill_of_lading_number: string | null;
    container_numbers: string[];
    gross_weight: number | null;
    weight_unit: string | null;
    net_weight: number | null;
    net_weight_unit: string | null;
  };
};

export type OperationsCopilotContext = {
  userEmail: string;
  workspaceName: string;
  shipmentCount: number;
  documentCount: number;
  pendingCount: number;
  discrepancyCount: number;
  documents: CopilotDocument[];
};

type Message = { id: string; role: "assistant" | "user"; content: string };

const DAILY_LIMIT = 15;
const quickActions = [
  "Why is my uploaded file flagged?",
  "Check container MSKU9048215",
  "Write a WhatsApp fix message for my supplier",
  "Explain FOB vs CIF in simple words"
];

function localDateKey() {
  const date = new Date();
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
}

function usageStorageKey() {
  return "kyrqen-helper-usage:" + localDateKey();
}

function introMessage(context: OperationsCopilotContext | null) {
  if (!context) return "Ask about a document, container number, weight or trade ¶»§q«^