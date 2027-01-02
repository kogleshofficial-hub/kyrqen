"use client";

import Link from "next/link";
import { useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { extractTextItems, getDocumentProxy } from "unpdf";
import { analyzeFreightPacket, type FreightRuleFlag, type LocalEvidencePage, type LocalFreightDocument } from "@/lib/kyrqen-rules-engine";
import {
  groupPdfTextItemsIntoLines,
  type PositionedPdfTextItem
} from "@/lib/extraction/pdfEvidence";
import { runBrowserPdfOcr } from "@/lib/extraction/browserOcr";

type CheckState =
  | { status: "idle" }
  | { status: "working"; message: string }
  | { status: "done"; documents: LocalFreightDocument[]; flags: FreightRuleFlag[]; engineVersion: string; pagesWithText: number; totalPages: number; scanTimeMs: number }
  | { status: "error"; message: string };

type PresetId = "ocean" | "air" | "carrier" | "clean";

const samplePackets: Record<PresetId, LocalFreightDocument[]> = {
  ocean: [
    {
      id: "sample-bl",
      fileName: "BL-0148.pdf",
      kind: "bill_of_lading",
      pages: [{ pageNumber: 1, width: 612, height: 792, lines: [
        { text: "BILL OF LADING", lineNumber: 1, y: 42 },
        { text: "CONTAINER NO: MSKU9048215", lineNumber: 18, y: 352 },
        { text: "GROSS WEIGHT: 18,450 KG", lineNumber: 19, y: 370 },
        { text: "SEAL NO: ABCD-123456", lineNumber: 20, y: 388 },
        { text: "INCOTERMS 2020: FOB PORT KLANG", lineNumber: 21, y: 406 },
        { text: "FREIGHT PREPAID", lineNumber: 22, y: 424 },
        { text: "PORT OF LOADING: CNSHA", lineNumber: 23, y: 442 },
        { text: "PORT OF DISCHARGE: NLRTM", lineNumber: 24, y: 460 }
      ] }]
    },
    {
      id: "sample-invoice",
      fileName: "INV-0148.pdf",
      kind: "commercial_invoice",
      pages: [{ pageNumber: 1, width: 612, height: 792, lines: [
        { text: "COMMERCIAL INVOICE", lineNumber: 1, y: 42 },
        { text: "INVOICE NO: INV-2026-0148", lineNumber: 14, y: 300 },
        { text: "120 CTNS", lineNumber: 15, y: 318 },
        { text: "HS CODE: 8507.60", lineNumber: 16, y: 336 }
      ] }]
    },
    {
      id: "sample-packing",
      fileName: "PL-0148.pdf",
      kind: "packing_list",
      pages: [{ pageNumber: 1, width: 612, height: 792, lines: [
        { text: "PACKING LIST", lineNumber: 1, y: 42 },
        { text: "CONTAINER NO: MSKU9048215", lineNumber: 14, y: 300 },
        { text: "GROSS WEIGHT: 18,570 KG", lineNumber: 15, y: 318 },
        { text: "NET WEIGHT: 17,900 KG", lineNumber: 16, y: 336 },
        { text: "SEAL: WXYZ-987654", lineNumber: 17, y: 354 },
        { text: "10 PLTS", lineNumber: 18, y: 372 }
      ] }]
    }
  ],
  air: [
    {
      id: "sample-awb",
      fileName: "MAWB-123-12345678.pdf",
      kind: "air_waybill",
      pages: [{ pageNumber: 1, width: 612, height: 792, lines: [
        { text: "MASTER AIR WAYBILL", lineNumber: 1, y: 42 },
        { text: "AWB NUMBER: 123-12345678", lineNumber: 8, y: 180 },
        { text: "ORIGIN: KUL", lineNumber: 12, y: 252 },
        { text: "DESTINATION: SIN", lineNumber: 13, y: 270 },
        { text: "GROSS WEIGHT: 125 KG", lineNumber: 18, y: 360 }
      ] }]
    }
  ],
  carrier: [
    {
      id: "sample-carrier-quote",
      fileName: "carrier-quote-0148.pdf",
      kind: "other",
      pages: [{ pageNumber: 1, width: 612, height: 792, lines: [
        { text: "CARRIER QUOTE", lineNumber: 1, y: 42 },
        { text: "BOOKING REF: GLOBAL-OCEAN-0148", lineNumber: 8, y: 180 },
        { text: "QUOTE OCEAN FREIGHT: USD 1,200.00", lineNumber: 16, y: 324 },
        { text: "QUOTE THC: USD 300.00", lineNumber: 17, y: 342 }
      ] }]
    },
    {
      id: "sample-carrier-invoice",
      fileName: "carrier-invoice-0148.pdf",
      kind: "other",
      pages: [{ pageNumber: 1, width: 612, height: 792, lines: [
        { text: "CARRIER INVOICE", lineNumber: 1, y: 42 },
        { text: "BOOKING REF: GLOBAL-OCEAN-0148", lineNumber: 8, y: 180 },
        { text: "BILLED OCEAN FREIGHT: USD 1,300.00", lineNumber: 16, y: 324 },
        { text: "BILLED THC: USD 385.00", lineNumber: 17, y: 342 }
      ] }]
    }
  ],
  clean: [
    {
      id: "sample-clean-bl",
      fileName: "clean-bill-of-lading.pdf",
      kind: "bill_of_lading",
      pages: [{ pageNumber: 1, width: 612, height: 792, lines: [
        { text: "BILL OF LADING", lineNumber: 1, y: 42 },
        { text: "CONTAINER NO: CSQU3054383", lineNumber: 10, y: 216 },
        { text: "GROSS WEIGHT: 18,450 KG", lineNumber: 11, y: 234 },
        { text: "NET WEIGHT: 17,900 KG", lineNumber: 12, y: 252 },
        { text: "SEAL NO: SEAL-123456", lineNumber: 13, y: 270 },
        { text: "PORT OF LOADING: MYPKG", lineNumber: 14, y: 288 },
        { text: "PORT OF DISCHARGE: SGSIN", lineNumber: 15, y: 306 }
      ] }]
    },
    {
      id: "sample-clean-invoice",
      fileName: "clean-commercial-invoice.pdf",
      kind: "commercial_invoice",
      pages: [{ pageNumber: 1, width: 612, height: 792, lines: [
        { text: "COMMERCIAL INVOICE", lineNumber: 1, y: 42 },
        { text: "INVOICE NO: INV-2027-001", lineNumber: 10, y: 216 },
        { text: "120 CTNS", lineNumber: 11, y: 234 },
        { text: "HS CODE: 8507.60", lineNumber: 12, y: 252 }
      ] }]
    },
    {
      id: "sample-clean-packing",
      fileName: "clean-packing-list.pdf",
      kind: "packing_list",
      pages: [{ pageNumber: 1, width: 612, height: 792, lines: [
        { text: "PACKING LIST", lineNumber: 1, y: 42 },
        { text: "INVOICE NO: INV-2027-001", lineNumber: 8, y: 180 },
        { text: "CONTAINER NO: CSQU3054383", lineNumber: 9, y: 198 },
        { text: "GROSS WEIGHT: 18,450 KG", lineNumber: 10, y: 216 },
        { text: "NET WEIGHT: 17,900 KG", lineNumber: 11, y: 234 },
        { text: "SEAL: SEAL-123456", lineNumber: 12, y: 252 },
        { text: "120 CTNS", lineNumber: 13, y: 270 }
      ] }]
    },
    {
      id: "sample-clean-awb",
      fileName: "clean-master-awb.pdf",
      kind: "air_waybill",
      pages: [{ pageNumber: 1, width: 612, height: 792, lines: [
        { text: "MASTER AIR WAYBILL", lineNumber: 1, y: 42 },
        { text: "AWB NUMBER: 123-12345675", lineNumber: 8, y: 180 }
      ] }]
    },
    {
      id: "sample-clean-origin",
      fileName: "clean-certificate-of-origin.pdf",
      kind: "certificate_of_origin",
      pages: [{ pageNumber: 1, width: 612, height: 792, lines: [
        { text: "CERTIFICATE OF ORIGIN", lineNumber: 1, y: 42 },
        { text: "INVOICE NO: INV-2027-001", lineNumber: 8, y: 180 },
        { text: "HS CODE: 8507.60", lineNumber: 9, y: 198 }
      ] }]
    }
  ]
};

const presetLabels: Array<{ id: PresetId; label: string }> = [
  { id: "ocean", label: "Ocean Packet · SHA to RTM" },
  { id: "air", label: "Air Waybill · Mod-7" },
  { id: "carrier", label: "Carrier Invoice Audit · $185 over quote" },
  { id: "clean", label: "Clean Shipment Packet" }
];

function riskNote(flag: FreightRuleFlag) {
  return flag.risk.label;
}

function makeCorrectionDraft(flag: FreightRuleFlag, short: boolean) {
  const references = flag.evidence.map((item) =>
    item.fileName + " (Page " + item.pageNumber + ", Line " + item.lineNumber + ")"
  ).join("; ");
  if (short) {
    return "Hi, could you please check this shipment detail?\n\n"
      + "• " + flag.title + "\n"
      + "• " + flag.message + "\n"
      + "• Source: " + references + "\n\n"
      + "Please confirm the correct value against your original record and share an updated document if needed. Nothing has been changed.";
  }
  return "Subject: Please confirm a shipment document detail\n\n"
    + "Hello,\n\n"
    + "During our document review, we found a detail that needs your confirmation.\n\n"
    + "Finding: " + flag.title + "\n"
    + "Details: " + flag.message + "\n"
    + "Source evidence: " + references + "\n\n"
    + "Please check the original records and confirm the correct value. If a correction is needed, please send a revised source document. No document has been changed by this request.\n\n"
    + "Thank you.";
}

function formatScanTime(milliseconds: number) {
  return (milliseconds / 1000).toFixed(1) + "s";
}

function renderEvidenceLine(line: string, flag: FreightRuleFlag) {
  const pattern = flag.code.startsWith("CONTAINER")
    ? /\b([A-Z]{3}[UJZ])\s?-?(\d{6})\s?-?(\d)\b/g
    : /\b[0-9][0-9,]*(?:\.[0-9]+)?\s*(?:KG|KGS|LB|LBS|MT|MTS|TONNE|TONNES)\b/gi;
  const nodes: Array<string | { value: string; highlighted: true }> = [];
  let cursor = 0;
  for (const match of line.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > cursor) nodes.push(line.slice(cursor, index));
    nodes.push({ value: match[0], highlighted: true });
    cursor = index + match[0].length;
  }
  if (!nodes.length) return <mark className={"kr-local-evidence-highlight " + (flag.severity === "red" ? "is-red" : "is-amber")}>{line}</mark>;
  if (cursor < line.length) nodes.push(line.slice(cursor));
  return nodes.map((node, index) => typeof node === "string"
    ? <span key={index}>{node}</span>
    : <mark className="kr-local-evidence-highlight" key={index}>{node.value}</mark>
  );
}

function makeDocumentId(index: number, file: File) {
  return "local-" + index + "-" + file.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 32);
}

async function extractLocalDocuments(files: File[], useOcr: boolean, onProgress: (message: string) => void) {
  const documents: LocalFreightDocument[] = [];
  for (let index = 0; index < files.length; index += 1) {
    const file = files[index];
    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
      throw new Error(file.name + " is not a PDF file.");
    }
    if (file.size > 12 * 1024 * 1024) {
      throw new Error(file.name + " is larger than the 12 MB local-check limit.");
    }

    onProgress("Reading " + file.name + " in this browser…");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const pdf = await getDocumentProxy(bytes, { maxImageSize: 16_777_216 });
    if (pdf.numPages < 1 || pdf.numPages > 40) {
      throw new Error(file.name + " has " + pdf.numPages + " pages. Local checks support 1–40 pages per PDF.");
    }

    const textResult = await extractTextItems(pdf);
    const pages: LocalEvidencePage[] = [];
    for (let pageIndex = 0; pageIndex < pdf.numPages; pageIndex += 1) {
      const pageNumber = pageIndex + 1;
      const pageProxy = await pdf.getPage(pageNumber);
      const viewport = pageProxy.getViewport({ scale: 1 });
      const items = (textResult.items[pageIndex] ?? []) as PositionedPdfTextItem[];
      const lines = groupPdfTextItemsIntoLines(items);
      pages.push({
        pageNumber,
        width: viewport.width,
        height: viewport.height,
        lines: lines.map((line, lineIndex) => ({
          text: line.text,
          lineNumber: lineIndex + 1,
          y: line.items.reduce((sum, item) => sum + item.y, 0) / Math.max(1, line.items.length),
          x: Math.min(...line.items.map((item) => item.x)),
          width: Math.max(...line.items.map((item) => item.x + item.width)) - Math.min(...line.items.map((item) => item.x)),
          height: Math.max(...line.items.map((item) => item.y + item.height)) - Math.min(...line.items.map((item) => item.y))
        }))
      });
    }

    if (useOcr) {
      const ocr = await runBrowserPdfOcr(file, "eng+msa", onProgress);
      const byPage = new Map(ocr.pages.map((page) => [page.page_number, page]));
      for (const page of pages) {
        const ocrPage = byPage.get(page.pageNumber);
        if (!ocrPage || page.lines.some((line) => line.text.trim().length >= 30)) continue;
        page.width = ocrPage.width;
        page.height = ocrPage.height;
        page.lines = ocrPage.items.map((item, lineIndex) => ({
          text: item.lineText,
          lineNumber: lineIndex + 1,
          y: item.y,
          x: item.x,
          width: item.width,
          height: item.height
        }));
      }
    }

    documents.push({
      id: makeDocumentId(index, file),
      fileName: file.name,
      pages
    });
  }
  return documents;
}

export function LocalPdfPacketCheck({ mode = "public" }: { mode?: "public" | "workspace" }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [ocrEnabled, setOcrEnabled] = useState(false);
  const [state, setState] = useState<CheckState>({ status: "idle" });
  const [selectedFlagId, setSelectedFlagId] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<"all" | "red" | "amber">("all");
  const [resolvedFlagIds, setResolvedFlagIds] = useState<string[]>([]);
  const [copyStatus, setCopyStatus] = useState("");

  const visibleFlags = useMemo(() => {
    if (state.status !== "done") return [];
    if (activeFilter === "red") return state.flags.filter((flag) => flag.severity === "red");
    if (activeFilter === "amber") return state.flags.filter((flag) => flag.severity === "amber");
    return state.flags;
  }, [state, activeFilter]);

  const selectedFlag = useMemo(() => (
    state.status === "done"
      ? visibleFlags.find((flag) => flag.id === selectedFlagId) ?? visibleFlags[0] ?? null
      : null
  ), [state, visibleFlags, selectedFlagId]);

  const redCount = state.status === "done" ? state.flags.filter((flag) => flag.severity === "red").length : 0;
  const amberCount = state.status === "done" ? state.flags.filter((flag) => flag.severity === "amber").length : 0;
  const unresolvedCount = state.status === "done" ? state.flags.filter((flag) => !resolvedFlagIds.includes(flag.id)).length : 0;
  const riskNotes = state.status === "done"
    ? [...new Set(state.flags.map((flag) => flag.risk.label))]
    : [];

  async function runCheck(files: File[]) {
    const usable = files.filter((file) => file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf");
    if (!usable.length) {
      setState({ status: "error", message: "Choose one or more PDF files to check." });
      return;
    }
    const startedAt = performance.now();
    setResolvedFlagIds([]);
    setActiveFilter("all");
    setCopyStatus("");
    setState({ status: "working", message: "Scanning pages..." });
    try {
      const documents = await extractLocalDocuments(usable, ocrEnabled, (message) => {
        setState({ status: "working", message: "Scanning pages... " + message });
      });
      const result = analyzeFreightPacket(documents);
      const pagesWithText = documents.reduce((total, document) => (
        total + document.pages.filter((page) => page.lines.some((line) => line.text.trim().length > 0)).length
      ), 0);
      const totalPages = documents.reduce((total, document) => total + document.pages.length, 0);
      setState({ status: "working", message: "Checking container digits... Checking weights & terms..." });
      await new Promise<void>((resolve) => window.setTimeout(resolve, 450));
      const scanTimeMs = Math.max(1, Math.round(performance.now() - startedAt));
      setSelectedFlagId(result.flags[0]?.id ?? null);
      setState({ status: "done", documents, flags: result.flags, engineVersion: result.version, pagesWithText, totalPages, scanTimeMs });
      if (inputRef.current) inputRef.current.value = "";
    } catch (error) {
      setState({
        status: "error",
        message: error instanceof Error ? error.message : "The local PDF check could not be completed."
      });
    }
  }

  async function loadPreset(id: PresetId) {
    const startedAt = performance.now();
    const documents = samplePackets[id];
    setResolvedFlagIds([]);
    setActiveFilter("all");
    setCopyStatus("");
    setState({ status: "working", message: "Scanning sample pages..." });
    const result = analyzeFreightPacket(documents);
    const pagesWithText = documents.reduce((total, document) => (
      total + document.pages.filter((page) => page.lines.some((line) => line.text.trim().length > 0)).length
    ), 0);
    const totalPages = documents.reduce((total, document) => total + document.pages.length, 0);
    setState({ status: "working", message: "Checking container digits... Checking weights & terms..." });
    await new Promise<void>((resolve) => window.setTimeout(resolve, 450));
    const scanTimeMs = Math.max(1, Math.round(performance.now() - startedAt));
    setSelectedFlagId(result.flags[0]?.id ?? null);
    setState({ status: "done", documents, flags: result.flags, engineVersion: result.version, pagesWithText, totalPages, scanTimeMs });
  }

  function onFilesChanged(event: ChangeEvent<HTMLInputElement>) {
    void runCheck(Array.from(event.target.files ?? []));
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragActive(false);
    void runCheck(Array.from(event.dataTransfer.files ?? []));
  }

  function markResolved(flagId: string) {
    setResolvedFlagIds((current) => current.includes(flagId)
      ? current.filter((id) => id !== flagId)
      : [...current, flagId]
    );
  }

  async function copyFix(short: boolean) {
    if (!selectedFlag) return;
    try {
      await navigator.clipboard.writeText(makeCorrectionDraft(selectedFlag, short));
      setCopyStatus(short ? "WhatsApp note copied." : "Email fix copied.");
    } catch {
      setCopyStatus("Clipboard access was blocked. Select the source details and copy them manually.");
    }
  }

  const isCompleteText = state.status === "done" && state.totalPages > 0 && state.pagesWithText === state.totalPages;
  const isClean = state.status === "done" && state.flags.length === 0 && isCompleteText;
  const reviewHref = mode === "workspace" ? "/workspace/queue" : "/signup";
  const reviewLabel = mode === "workspace" ? "Open secure review queue" : "Create a free workspace";

  return (
    <section className={"kr-local-check " + (mode === "workspace" ? "is-workspace" : "is-public")} aria-labelledby="kr-local-check-title">
      <div className="kr-local-check-top">
        <div>
          <span className="kr-local-kicker">BROWSER-LOCAL FREIGHT CHECK</span>
          <h2 id="kr-local-check-title">{mode === "workspace" ? "Check a packet before you record it." : "Check the packet before it moves."}</h2>
          <p>Extract selectable PDF text and run deterministic freight checks in this tab. No PDF is sent to Kyrqen&apos;s server by this local checker.</p>
        </div>
        <span className="kr-local-privacy"><span aria-hidden="true">●</span> YOUR PDF STAYS IN THIS BROWSER</span>
      </div>

      <div className="kr-local-steps" aria-label="Kyrqen&apos;s three-step workflow">
        <div><b>1</b><strong>Drop files</strong></div>
        <span aria-hidden="true">→</span>
        <div><b>2</b><strong>Review flags</strong></div>
        <span aria-hidden="true">→</span>
        <div><b>3</b><strong>Approve &amp; send</strong></div>
      </div>

      <div
        className={"kr-local-dropzone" + (dragActive ? " is-active" : "")}
        onDragEnter={(event) => { event.preventDefault(); setDragActive(true); }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={(event) => {
          if (event.currentTarget === event.target) setDragActive(false);
        }}
        onDrop={onDrop}
        role="region"
        aria-label="Drop PDF files for local freight checks"
      >
        <span className="kr-local-upload-icon" aria-hidden="true">PDF</span>
        <strong>Drop one or more shipment PDFs here</strong>
        <span>Bill of Lading · Commercial Invoice · Packing List · Air Waybill</span>
        <div className="kr-local-drop-actions">
          <button type="button" onClick={() => inputRef.current?.click()}>Choose PDF files</button>
          <span>or try a preset</span>
        </div>
        <input ref={inputRef} type="file" accept="application/pdf,.pdf" multiple onChange={onFilesChanged} hidden />
      </div>

      <div className="kr-local-presets" aria-label="Try a sample check">
        {presetLabels.map((preset) => (
          <button key={preset.id} type="button" onClick={() => void loadPreset(preset.id)}>{preset.label}</button>
        ))}
      </div>

      <div className="kr-local-modes" role="group" aria-label="Choose local PDF extraction mode">
        <label className={"kr-local-ocr" + (!ocrEnabled ? " is-selected" : "")}>
          <input type="radio" name="local-pdf-mode" checked={!ocrEnabled} onChange={() => setOcrEnabled(false)} />
          <span><strong>Fast Text PDF Extraction (Instant)</strong><small>Read selectable text in this browser. Best for digitally generated PDFs.</small></span>
        </label>
        <label className={"kr-local-ocr" + (ocrEnabled ? " is-selected" : "")}>
          <input type="radio" name="local-pdf-mode" checked={ocrEnabled} onChange={() => setOcrEnabled(true)} />
          <span><strong>Scanned PDF OCR Mode (Local Tesseract.js)</strong><small>Run OCR in this browser. The OCR script and language data are fetched by the browser; your PDF pixels are not uploaded.</small></span>
        </label>
      </div>

      {state.status === "working" ? (
        <div className="kr-local-scan-status" role="status">
          <div><span>LOCAL SCAN</span><strong>{state.message}</strong></div>
          <div className="kr-local-scan-track" key={state.message}><i /></div>
          <small>Scanning pages · Checking container digits · Checking weights &amp; terms</small>
        </div>
      ) : null}
      {state.status === "error" ? (
        <p className="kr-local-state is-error" role="alert">{state.message}</p>
      ) : null}

      {state.status === "done" ? (
        <div className="kr-local-results" aria-live="polite">
          <div className="kr-local-scan-sweep" aria-hidden="true"><i /></div>

          {state.flags.length ? (
            <section className={"kr-local-summary-banner " + (redCount ? "has-red" : "has-amber")}>
              <div className="kr-local-summary-copy">
                <span className="kr-local-kicker">SCAN COMPLETE · {state.pagesWithText}/{state.totalPages} PAGES WITH TEXT</span>
                <strong>{state.flags.length} finding{state.flags.length === 1 ? "" : "s"} need review in {formatScanTime(state.scanTimeMs)}</strong>
                <p>{redCount} must fix · {amberCount} double check · {unresolvedCount} unresolved</p>
                {riskNotes.length ? <small>Estimated exposure: {riskNotes.join(" · ")}. These are estimates, not guaranteed savings.</small> : null}
              </div>
              <div className="kr-local-summary-action">
                <span className="kr-local-summary-total">{state.flags.length}</span>
                <Link href={reviewHref}>{reviewLabel} <span aria-hidden="true">→</span></Link>
              </div>
            </section>
          ) : isClean ? (
            <section className="kr-local-summary-banner is-clean">
              <div className="kr-local-summary-copy">
                <span className="kr-local-kicker">SCAN COMPLETE · {state.pagesWithText}/{state.totalPages} PAGES WITH TEXT</span>
                <strong><span className="kr-local-success-check">✓</span> All configured checks passed</strong>
                <p>No configured rule found a mismatch in the readable text. This is not customs clearance or proof that the source document is genuine.</p>
              </div>
              <div className="kr-local-summary-action">
                <span className="kr-local-summary-total">✓</span>
                <Link href={reviewHref}>{reviewLabel} <span aria-hidden="true">→</span></Link>
              </div>
            </section>
          ) : (
            <section className="kr-local-summary-banner has-amber">
              <div className="kr-local-summary-copy">
                <span className="kr-local-kicker">SCAN COMPLETE · TEXT COVERAGE NEEDS REVIEW</span>
                <strong>No rule flags, but the packet is not fully readable</strong>
                <p>Readable text was found on {state.pagesWithText} of {state.totalPages} pages. Enable OCR or inspect the remaining pages manually.</p>
              </div>
              <div className="kr-local-summary-action">
                <span className="kr-local-summary-total">!</span>
                <Link href={reviewHref}>{reviewLabel} <span aria-hidden="true">→</span></Link>
              </div>
            </section>
          )}

          {state.pagesWithText < state.totalPages ? (
            <p className="kr-local-state" role="status">Readable text was found on {state.pagesWithText} of {state.totalPages} pages. Check the remaining pages manually or enable local OCR.</p>
          ) : null}

          <div className="kr-local-filter-row" role="group" aria-label="Filter findings">
            <button type="button" className={activeFilter === "all" ? "is-active" : ""} onClick={() => { setActiveFilter("all"); setCopyStatus(""); }}>All Findings ({state.flags.length})</button>
            <button type="button" className={activeFilter === "red" ? "is-active" : ""} onClick={() => { setActiveFilter("red"); setCopyStatus(""); }}>Must Fix (Red) ({redCount})</button>
            <button type="button" className={activeFilter === "amber" ? "is-active" : ""} onClick={() => { setActiveFilter("amber"); setCopyStatus(""); }}>Double Check (Amber) ({amberCount})</button>
          </div>

          <div className="kr-local-result-grid">
            <div className="kr-local-flag-list">
              {visibleFlags.length ? visibleFlags.map((flag) => {
                const resolved = resolvedFlagIds.includes(flag.id);
                return (
                  <article className={"kr-local-flag-card" + (selectedFlag?.id === flag.id ? " is-selected" : "") + (resolved ? " is-resolved" : "")} key={flag.id}>
                    <button className="kr-local-flag" type="button" onClick={() => setSelectedFlagId(flag.id)} aria-pressed={selectedFlag?.id === flag.id}>
                      <span className={"kr-local-severity " + (flag.severity === "red" ? "is-red" : "is-amber")}>{flag.severity === "red" ? "MUST FIX" : "DOUBLE CHECK"}</span>
                      <strong>{flag.title}</strong>
                      <small>{flag.message}</small>
                      <span className="kr-local-risk-pill"><b>Estimated risk to prevent:</b> {riskNote(flag)}</span>
                      <span className="kr-local-citations">{flag.evidence.map((citation) => citation.fileName + " · Page " + citation.pageNumber + " · Line " + citation.lineNumber).join(" / ")}</span>
                    </button>
                    <button type="button" className="kr-local-resolve-button" onClick={() => markResolved(flag.id)}>
                      {resolved ? "✓ Resolved" : "Mark resolved"}
                    </button>
                  </article>
                );
              }) : (
                <div className="kr-local-filter-empty">
                  <strong>No findings in this group.</strong>
                  <span>Choose another filter to view the rest of the packet review.</span>
                </div>
              )}
              <small className="kr-local-resolve-note">Resolved marks are only for this browser review. They do not approve or change a shipment record.</small>
            </div>

            <aside className="kr-local-evidence" aria-label="Selected source evidence">
              <span className="kr-local-kicker">SOURCE EVIDENCE &amp; QUICK FIX</span>
              {selectedFlag ? (
                <>
                  <strong>{selectedFlag.title}</strong>
                  <p className="kr-local-evidence-intro">{selectedFlag.message}</p>
                  {selectedFlag.evidence.map((citation) => (
                    <article key={citation.documentId + ":" + citation.pageNumber + ":" + citation.lineNumber}>
                      <div className="kr-local-evidence-meta">
                        <strong>{citation.fileName}</strong>
                        <span>Page {citation.pageNumber} · Line {citation.lineNumber}</span>
                      </div>
                      <pre><code>{renderEvidenceLine(citation.sourceLine, selectedFlag)}</code></pre>
                    </article>
                  ))}
                  <div className="kr-local-copy-actions">
                    <button type="button" onClick={() => void copyFix(false)}>Copy Email Fix</button>
                    <button type="button" onClick={() => void copyFix(true)}>Copy for WhatsApp / WeChat</button>
                  </div>
                  {copyStatus ? <p className="kr-local-copy-status" role="status">{copyStatus}</p> : null}
                </>
              ) : (
                <>
                  <strong>No finding selected</strong>
                  <p>Select a finding to see the exact source line, page and a ready-to-copy correction request.</p>
                </>
              )}
              <p className="kr-local-footnote">Source text is shown as extracted. Confirm the original PDF before asking a supplier to amend a document.</p>
            </aside>
          </div>
        </div>
      ) : null}
      <p className="kr-local-disclaimer">Local mode does not save to your workspace or send a correction. Use the secure workspace review steps to approve and record shipment changes.</p>
    </section>
  );
}