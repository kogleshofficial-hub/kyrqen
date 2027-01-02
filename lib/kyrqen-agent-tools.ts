import { validateISO6346ContainerNumber } from "./compliance/iso6346.ts";
import { validateIataAirWaybillNumber } from "./compliance/tradeValidator.ts";

export type AgentDocument = { shipment_id?: string | null; document_type?: string | null; file_name: string; extraction_review_status?: string | null; missing_fields?: string[] | null; processing_error?: string | null; extracted_data?: Record<string, unknown> | null };
export type AgentShipment = { reference?: string | null; bill_of_lading_number?: string | null; air_waybill_number?: string | null; container_numbers?: string[] | null; incoterms?: string | null; freight_payment_terms?: string | null; origin_unlocode?: string | null; destination_unlocode?: string | null; gross_weight?: number | null; weight_unit?: string | null; net_weight?: number | null; net_weight_unit?: string | null };
export type AgentDiscrepancy = { id?: string; shipment_id?: string; title: string; description: string; field_key: string; severity: string; rule_code: string; observed_values?: unknown; source_document_ids?: string[]; status?: string };
export type WorkspaceSnapshot = { workspaceName: string; shipmentCount: number; documentCount: number; pendingCount: number; discrepancyCount: number; documents: AgentDocument[]; shipments: AgentShipment[]; discrepancies: AgentDiscrepancy[] };
export type AgentToolResult = { verifiedFacts: Record<string, unknown>; badges: string[]; localSummary: string };

const PORTS: Record<string, { name: string; country: string }> = {
  MYPKG: { name: "Port Klang", country: "Malaysia" }, SGSIN: { name: "Singapore", country: "Singapore" },
  CNSHA: { name: "Shanghai", country: "China" }, NLRTM: { name: "Rotterdam", country: "Netherlands" },
  USLAX: { name: "Los Angeles", country: "United States" }, DEHAM: { name: "Hamburg", country: "Germany" },
  KRPUS: { name: "Busan", country: "South Korea" }, AEJEA: { name: "Jebel Ali", country: "United Arab Emirates" }
};
const toKg = (n: number, unit: string): number | null => {
  const u = unit.toLowerCase().replace(/s$/, "");
  if (u === "kg") return n;
  if (u === "lb") return n * 0.45359237;
  if (["mt", "t", "tonne"].includes(u)) return n * 1000;
  return null;
};
const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 3 });

function makeSupplierDraft(language: string, filename: string, issues: string[]) {
  const details = issues.join("; ") || "please confirm the shipment details against the source record";
  const drafts: Record<string, { email: string; chat: string }> = {
    en: { email: "Subject: Please check and correct " + filename + "\n\nHello,\n\nOur document check found details that need your review: " + details + ". Please compare these details with the original records and send a corrected copy if needed. Please do not guess missing values.\n\nThank you,\nOperations Team", chat: "Hello, could you please check " + filename + "?\n• Please confirm: " + details + ".\n• Compare with the original records and send an updated copy if needed. Thank you." },
    ms: { email: "Subjek: Mohon semak dan betulkan " + filename + "\n\nSalam sejahtera,\n\nSemakan dokumen kami menemui maklumat yang perlu disahkan: " + details + ". Sila bandingkan dengan rekod asal dan hantar salinan yang dibetulkan jika perlu. Jangan meneka maklumat yang tiada.\n\nTerima kasih,\nPasukan Operasi", chat: "Salam, boleh semak " + filename + "?\n• Sila sahkan: " + details + ".\n• Bandingkan dengan rekod asal dan hantar salinan terkini jika perlu. Terima kasih." },
    zh: { email: "主题：请核对并更正 " + filename + "\n\n您好，\n\n文件检查发现以下信息需要确认：" + details + "。请对照原始记录核实，并在需要时发送更正后的文件。请勿猜测缺失信息。\n\n谢谢，\n运营团队", chat: "您好，请协助核对 " + filename + "。\n• 需要确认：" + details + "。\n• 请对照原始记录，必要时发送更新文件。谢谢。" },
    es: { email: "Asunto: Revisar y corregir " + filename + "\n\nHola,\n\nLa revisión del documento encontró datos que necesitan confirmación: " + details + ". Compare estos datos con los registros originales y envíe una copia corregida si hace falta. No suponga los datos que faltan.\n\nGracias,\nEquipo de Operaciones", chat: "Hola, ¿podrían revisar " + filename + "?\n• Confirmen: " + details + ".\n• Comparen con los registros originales y envíen una copia actualizada si hace falta. Gracias." }
  };
  return drafts[language] ?? drafts.en;
}

export function runKyrqenAgentTools(prompt: string, workspace: WorkspaceSnapshot, language = "en"): AgentToolResult {
  const structuredWeights = [
    ...workspace.documents.flatMap(doc => {
      const data = doc.extracted_data ?? {};
      const values: string[] = [];
      if (data.gross_weight !== null && data.gross_weight !== undefined) values.push("gross " + String(data.gross_weight) + " " + String(data.weight_unit ?? "kg"));
      if (data.net_weight !== null && data.net_weight !== undefined) values.push("net " + String(data.net_weight) + " " + String(data.net_weight_unit ?? data.weight_unit ?? "kg"));
      return values;
    }),
    ...workspace.shipments.flatMap(shipment => {
      const values: string[] = [];
      if (shipment.gross_weight !== null && shipment.gross_weight !== undefined) values.push("gross " + String(shipment.gross_weight) + " " + String(shipment.weight_unit ?? "kg"));
      if (shipment.net_weight !== null && shipment.net_weight !== undefined) values.push("net " + String(shipment.net_weight) + " " + String(shipment.net_weight_unit ?? shipment.weight_unit ?? "kg"));
      return values;
    })
  ];
  const text = [prompt, ...structuredWeights, ...workspace.documents.map(d => [d.file_name, ...(d.missing_fields ?? []), d.processing_error ?? "", JSON.stringify(d.extracted_data ?? {})].join(" ")), ...workspace.shipments.map(s => JSON.stringify(s)), ...workspace.discrepancies.map(d => JSON.stringify(d))].join("\n");
  const upper = text.toUpperCase();
  const facts: Record<string, unknown> = {
    workspace: workspace.workspaceName,
    counts: { shipments: workspace.shipmentCount, documents: workspace.documentCount, pending: workspace.pendingCount, openDiscrepancies: workspace.discrepancyCount },
    openDiscrepancies: workspace.discrepancies.slice(0, 30)
  };
  const badges: string[] = ["Read " + workspace.documents.length + " workspace file(s)"];
  const summaries: string[] = [];
  const containers = [...new Set(upper.match(/\b[A-Z]{3}[UJZ][0-9]{7}\b/g) ?? [])].slice(0, 30);
  if (containers.length) {
    const checks = containers.map(container => {
      const r = validateISO6346ContainerNumber(container);
      return { container, formatValid: r.formatValid, valid: r.valid, suppliedDigit: r.suppliedCheckDigit, expectedDigit: r.calculatedCheckDigit, suggestedCorrection: r.suggestedCorrection };
    });
    facts.containerChecks = checks;
    badges.push("Checked ISO 6346 container math");
    summaries.push(...checks.map(c => c.container + ": " + (c.formatValid ? (c.valid ? "check digit matches" : "check digit mismatch, supplied " + c.suppliedDigit + ", expected " + c.expectedDigit) : "invalid format") + "."));
  }
  const awbs = [...new Set(text.match(/\b\d{3}-?\d{8}\b/g) ?? [])].slice(0, 30);
  if (awbs.length) {
    const checks = awbs.map(awb => {
      const r = validateIataAirWaybillNumber(awb);
      return { awb: r.normalized, formatValid: r.formatValid, valid: r.valid, airlinePrefix: r.airlinePrefix, serialNumber: r.serialNumber, suppliedDigit: r.suppliedCheckDigit, expectedDigit: r.expectedCheckDigit };
    });
    facts.airWaybillChecks = checks;
    badges.push("Checked Master AWB Mod-7 math");
    summaries.push(...checks.map(c => c.awb + ": " + (c.formatValid ? (c.valid ? "Mod-7 digit matches" : "Mod-7 mismatch, supplied " + c.suppliedDigit + ", expected " + c.expectedDigit) : "invalid format") + "."));
  }
  const comparisons: Array<{ source: string; grossKg: number; netKg: number; differenceKg: number; netExceedsGross: boolean; variancePercent: number | null }> = [];
  const addComparison = (source: string, grossValue: unknown, grossUnit: unknown, netValue: unknown, netUnit: unknown) => {
    const gross = Number(grossValue), net = Number(netValue);
    if (!Number.isFinite(gross) || !Number.isFinite(net) || gross < 0 || net < 0) return;
    const grossKg = toKg(gross, String(grossUnit ?? "kg")), netKg = toKg(net, String(netUnit ?? grossUnit ?? "kg"));
    if (grossKg === null || netKg === null) return;
    const differenceKg = netKg - grossKg;
    comparisons.push({ source, grossKg: Number(grossKg.toFixed(6)), netKg: Number(netKg.toFixed(6)), differenceKg: Number(differenceKg.toFixed(6)), netExceedsGross: differenceKg > 0, variancePercent: grossKg > 0 ? Number((Math.abs(differenceKg) / grossKg * 100).toFixed(4)) : null });
  };
  for (const doc of workspace.documents) {
    const data = doc.extracted_data ?? {};
    addComparison(doc.file_name, data.gross_weight, data.weight_unit, data.net_weight, data.net_weight_unit);
  }
  for (const shipment of workspace.shipments) {
    addComparison(shipment.reference || shipment.bill_of_lading_number || shipment.air_waybill_number || "Shipment record", shipment.gross_weight, shipment.weight_unit, shipment.net_weight, shipment.net_weight_unit);
  }
  const promptPair = prompt.match(/gross(?:\s+weight)?\s*[:=]?\s*([\d,.]+)\s*(kg|kgs|lb|lbs|mt|t|tonnes?)\b[\s,;|\/-]{0,24}net(?:\s+weight)?\s*[:=]?\s*([\d,.]+)\s*(kg|kgs|lb|lbs|mt|t|tonnes?)\b/i);
  if (promptPair) addComparison("Question values", Number(promptPair[1].replace(/,/g, "")), promptPair[2], Number(promptPair[3].replace(/,/g, "")), promptPair[4]);
  const documentsByShipment = new Map<string, AgentDocument[]>();
  for (const doc of workspace.documents) {
    if (!doc.shipment_id) continue;
    const group = documentsByShipment.get(doc.shipment_id) ?? [];
    group.push(doc);
    documentsByShipment.set(doc.shipment_id, group);
  }
  const crossDocumentWeightComparisons: Array<{ shipmentId: string; field: string; sourceFile: string; comparedFile: string; sourceKg: number; comparedKg: number; differenceKg: number; variancePercent: number | null }> = [];
  for (const [shipmentId, docs] of documentsByShipment) {
    for (const field of ["gross_weight", "net_weight"] as const) {
      const unitField = field === "gross_weight" ? "weight_unit" : "net_weight_unit";
      const entries = docs.flatMap(doc => {
        const data = doc.extracted_data ?? {};
        const value = Number(data[field]);
        const kg = Number.isFinite(value) ? toKg(value, String(data[unitField] ?? data.weight_unit ?? "kg")) : null;
        return kg === null ? [] : [{ file: doc.file_name, documentType: doc.document_type ?? "unknown", kg }];
      });
      if (entries.length < 2) continue;
      const source = entries[0];
      for (const compared of entries.slice(1)) {
        if (source.documentType === compared.documentType) continue;
        const differenceKg = compared.kg - source.kg;
        crossDocumentWeightComparisons.push({
          shipmentId, field, sourceFile: source.file, comparedFile: compared.file,
          sourceKg: Number(source.kg.toFixed(6)), comparedKg: Number(compared.kg.toFixed(6)),
          differenceKg: Number(differenceKg.toFixed(6)),
          variancePercent: source.kg > 0 ? Number((Math.abs(differenceKg) / source.kg * 100).toFixed(4)) : null
        });
      }
    }
  }
  if (crossDocumentWeightComparisons.length) {
    facts.crossDocumentWeightComparisons = crossDocumentWeightComparisons;
    badges.push("Compared weights across linked files");
    summaries.push(...crossDocumentWeightComparisons.map(item => item.field + " differs between " + item.sourceFile + " and " + item.comparedFile + " by " + fmt(item.differenceKg) + " kg."));
  }
  if (comparisons.length) {
    facts.weightComparisons = comparisons;
    badges.push("Converted weights to kilograms");
    summaries.push(...comparisons.map(item => item.source + ": gross " + fmt(item.grossKg) + " kg; net " + fmt(item.netKg) + " kg; difference " + fmt(item.differenceKg) + " kg." + (item.netExceedsGross ? " Net exceeds gross and needs review." : "")));
  }
  const terms = [...new Set([...text.matchAll(/\b(EXW|FCA|FAS|FOB|CFR|CIF|CPT|CIP|DAP|DPU|DDP)\b/gi)].map(m => m[1].toUpperCase()))];
  const payments = [...new Set([...text.matchAll(/\b(PREPAID|COLLECT)\b/gi)].map(m => m[1].toUpperCase()))];
  if (terms.length) {
    facts.incoterms = terms.map(term => ({ term, sellerArrangesMainCarriage: ["CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP"].includes(term), sellerProvidesInsurance: ["CIF", "CIP"].includes(term), note: "Check the named place, Incoterms edition and sales contract. Freight wording alone does not prove a contradiction." }));
    if (payments.length) facts.freightPaymentTerms = payments;
    const paymentConflicts = terms.filter(term => ["CIF", "CFR"].includes(term) && payments.includes("COLLECT"));
    facts.incotermFreightReview = { terms, paymentTerms: payments, potentialConflicts: paymentConflicts, note: "A possible wording conflict is a review signal, not a final contract decision. Check the Incoterms edition, named port and sales contract." };
    badges.push("Checked Incoterms and freight wording");
    summaries.push("Incoterms found: " + terms.join(", ") + (payments.length ? ". Freight wording: " + payments.join(", ") : "") + (paymentConflicts.length ? ". Potential conflict: " + paymentConflicts.join(", ") + " with freight collect. Check the named port and contract." : ". Compare the contract and named place before calling this a mismatch."));
  }
  const ports = [...new Set(upper.match(/\b[A-Z]{2}[A-Z2-9]{3}\b/g) ?? [])].filter(code => PORTS[code]);
  if (ports.length) {
    facts.ports = ports.map(code => ({ code, ...PORTS[code] }));
    badges.push("Looked up known port codes");
    summaries.push(...ports.map(code => code + " is " + PORTS[code].name + ", " + PORTS[code].country + "."));
  }
  const pending = workspace.documents.filter(d => d.extraction_review_status === "pending");
  facts.pendingDocuments = pending.slice(0, 12).map(d => ({ fileName: d.file_name, documentType: d.document_type, shipmentId: d.shipment_id, missingFields: d.missing_fields ?? [], processingError: d.processing_error, extractedData: d.extracted_data ?? {} }));
  if (/whatsapp|wechat|supplier|carrier|shipper|draft.*message/i.test(prompt) && pending.length) {
    const doc = pending[0]; const issues = [...(doc.missing_fields ?? [])]; if (doc.processing_error) issues.push(doc.processing_error);
    for (const discrepancy of workspace.discrepancies.filter(item => !doc.shipment_id || item.shipment_id === doc.shipment_id)) issues.push(discrepancy.title + ": " + discrepancy.description);
    const draft = makeSupplierDraft(language, doc.file_name, issues);
    facts.supplierCorrectionDraft = { fileName: doc.file_name, language, email: draft.email, chat: draft.chat, sent: false };
    badges.push("Prepared a supplier correction draft");
  }
  if (!summaries.length) summaries.push("No container, AWB, weight, Incoterms or known port values were found in the question or latest workspace records.");
  summaries.push("Workspace: " + workspace.shipmentCount + " shipments, " + workspace.documentCount + " documents, " + workspace.pendingCount + " pending, " + workspace.discrepancyCount + " open discrepancy records.");
  if (workspace.discrepancies.length) summaries.push("Open flags: " + workspace.discrepancies.slice(0, 8).map(item => item.title + " (" + item.severity + ")").join("; "));
  return { verifiedFacts: facts, badges, localSummary: summaries.join("\n") };
}
