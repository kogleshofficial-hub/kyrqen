"use client";

import { useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { extractTextItems, getDocumentProxy } from "unpdf";
import { analyzeFreightPacket, type FreightRuleFlag, type LocalEvidencePage, type LocalFreightDocument } from "@/lib/kyrqen-rules-engine";
import {
  groupPdfTextItemsIntoLines,
  type PositionedPdfTextItem
} from "@/lib/extraction/pdfEvidence";
import { runBrowserPdfOcr } from "@/lib/extraction/browserOcr";
import HelpTip from "@/components/HelpTip";

type CheckState =
  | { status: "idle" }
  | { status: "working"; message: string }
  | { status: "done"; documents: LocalFreightDocument[]; flags: FreightRuleFlag[]; engineVersion: string; pagesWithText: number; totalPages: number }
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
  const [ocrEnabled, setOcrEnabled] = useState(() => {
    try {
      const saved = window.localStorage.getItem("kyrqen-workspace-preferences");
      if (saved) {
        const preferences = JSON.parse(saved) as { localOcr?: unknown };
        if (typeof preferences.localOcr === "boolean") return preferences.localOcr;
      }
    } catch {
      // Use the safe local OCR default when saved settings cannot be read.
    }
    return true;
  });
  const [state, setState] = useState<CheckState>({ status: "idle" });
  const [selectedFlagId, setSelectedFlagId] = useState<string | null>(null);

  const selectedFlag = useMemo(() => (
    state.status === "done"
      ? state.flags.find((flag) => flag.id === selectedFlagId) ?? state.flags[0] ?? null
      : null
  ), [state, selectedFlagId]);

  async function runCheck(files: File[]) {
    const usable = files.filter((file) => file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf");
    if (!usable.length) {
      setState({ status: "error", message: "Choose one or more PDF files to check." });
      return;
    }
    setState({ status: "working", message: "Starting local document check…" });
    try {
      const documents = await extractLocalDocuments(usable, ocrEnabled, (message) => setState({ status: "working", message }));
      let savedPreferences: Record<string, unknown> = {};
      try {
        const rawPreferences = window.localStorage.getItem("kyrqen-workspace-preferences");
        if (rawPreferences) savedPreferences = JSON.parse(rawPreferences) as Record<string, unknown>;
      } catch {
        savedPreferences = {};
      }
      const result = analyzeFreightPacket(documents, {
        strictContainer: savedPreferences.strictContainer !== false,
        strictWeight: savedPreferences.strictWeight !== false,
        weightTolerancePercent: typeof savedPreferences.weightTolerance === "number" ? savedPreferences.weightTolerance : 0.5,
        incoterms: savedPreferences.incoterms !== false
      });
      const pagesWithText = documents.reduce((total, document) => (
        total + document.pages.filter((page) => page.lines.some((line) => line.text.trim().length > 0)).length
      ), 0);
      const totalPages = documents.reduce((total, document) => total + document.pages.length, 0);
      setSelectedFlagId(result.flags[0]?.id ?? null);
      setState({ status: "done", documents, flags: result.flags, engineVersion: result.version, pagesWithText, totalPages });
      if (inputRef.current) inputRef.current.value = "";
    } catch (error) {
      setState({
        status: "error",
        message: error instanceof Error ? error.message : "The local PDF check could not be completed."
      });
    }
  }

  function loadPreset(id: PresetId) {
    const documents = samplePackets[id];
    const result = analyzeFreightPacket(documents);
    setSelectedFlagId(result.flags[0]?.id ?? null);
    const pagesWithText = documents.reduce((total, document) => (
      total + document.pages.filter((page) => page.lines.some((line) => line.text.trim().length > 0)).length
    ), 0);
    const totalPages = documents.reduce((total, document) => total + document.pages.length, 0);
    setState({ status: "done", documents, flags: result.flags, engineVersion: result.version, pagesWithText, totalPages });
  }

  function onFilesChanged(event: ChangeEvent<HTMLInputElement>) {
    void runCheck(Array.from(event.target.files ?? []));
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragActive(false);
    void runCheck(Array.from(event.dataTransfer.files ?? []));
  }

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
        <div><b>3</b><strong>Approve &amp; send</strong><HelpTip text="Confirm the numbers are right and lock this shipment record." /></div>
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
          <button type="button" onClick={() => inputRef.current?.click()}>Choose PDF files</button><HelpTip text="Read your PDF in the browser and check container numbers, weights, and terms." />
          <span>or try a preset</span>
        </div>
        <input ref={inputRef} type="file" accept="application/pdf,.pdf" multiple onChange={onFilesChanged} hidden />
      </div>

      <div className="kr-local-presets" aria-label="Try a sample check">
        {presetLabels.map((preset) => (
          <button key={preset.id} type="button" onClick={() => loadPreset(preset.id)}>{preset.label}</button>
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
        <p className="kr-local-state" role="status">{state.message}</p>
      ) : null}
      {state.status === "error" ? (
        <p className="kr-local-state is-error" role="alert">{state.message}</p>
      ) : null}

      {state.status === "done" ? (
        <div className="kr-local-results" aria-live="polite">
          <div className="kr-local-result-heading">
            <div><span className="kr-local-kicker">LOCAL RULE ENGINE · v{state.engineVersion}</span><strong>{state.flags.length ? state.flags.length + " findings need review" : state.pagesWithText === 0 ? "No selectable text found in these PDFs" : "No configured rules flagged the extracted text"}</strong></div>
            <span className={state.flags.length || state.pagesWithText === 0 ? "kr-local-status is-review" : "kr-local-status is-clear"}>{state.flags.length ? "REVIEW" : state.pagesWithText === 0 ? "TEXT NEEDED" : "NO FLAGS"}</span>
          </div>
          {state.pagesWithText === 0 ? (
            <p className="kr-local-state is-error" role="alert">No readable text was extracted. Enable local OCR for scanned pages or verify the original PDF manually. This packet cannot be marked clear.</p>
          ) : state.pagesWithText < state.totalPages ? (
            <p className="kr-local-state" role="status">Readable text was found on {state.pagesWithText} of {state.totalPages} pages. Check the remaining pages manually or enable local OCR.</p>
          ) : null}
          <div className="kr-local-result-grid">
            <div className="kr-local-flag-list">
              {state.flags.map((flag) => (
                <button className={"kr-local-flag" + (selectedFlag?.id === flag.id ? " is-selected" : "")} key={flag.id} type="button" onClick={() => setSelectedFlagId(flag.id)}>
                  <span className={"kr-local-severity " + (flag.severity === "red" ? "is-red" : "is-amber")}>{flag.severity.toUpperCase()}</span>
                  <strong>{flag.title}</strong>
                  <small>{flag.message}</small>
                  <span className="kr-local-risk-pill">{riskNote(flag)}</span>
                  <span className="kr-local-citations">{flag.evidence.map((citation) => citation.fileName + " · p." + citation.pageNumber + " · line " + citation.lineNumber).join(" / ")}</span>
                </button>
              ))}
            </div>
            <div className="kr-local-evidence">
              <span className="kr-local-kicker">SOURCE EVIDENCE</span>
              {selectedFlag ? (
                <>
                  <strong>{selectedFlag.title}</strong>
                  {selectedFlag.evidence.map((citation) => (
                    <article key={citation.documentId + ":" + citation.pageNumber + ":" + citation.lineNumber}>
                      <small>{citation.fileName} · page {citation.pageNumber} · line {citation.lineNumber}{citation.yCoordinate !== null ? " · y " + citation.yCoordinate.toFixed(1) : ""}</small>
                      <p>{citation.sourceLine}</p>
                    </article>
                  ))}
                </>
              ) : (
                <p>The local rule engine did not find a mismatch in the available source text.</p>
              )}
              <p className="kr-local-footnote">No flags means no configured rule fired on the readable text. It is not customs clearance, a dangerous-goods classification or proof that the source document is genuine. Blank or image-only pages still require manual inspection or local OCR.</p>
            </div>
          </div>
        </div>
      ) : null}
      <p className="kr-local-disclaimer">Local mode does not save to your workspace or send a correction. To create an auditable shipment record, use the authenticated workspace&apos;s separate upload, review and human approval steps.</p>
    </section>
  );
}
