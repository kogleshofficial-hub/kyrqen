"use client";

import { useEffect, useRef, useState } from "react";

type BoundingBox = { x: number; y: number; width: number; height: number };
type UnpdfModule = typeof import("unpdf");
type PdfDocumentProxy = Awaited<ReturnType<UnpdfModule["getDocumentProxy"]>>;

type Props = {
  documentId: string;
  fileName: string;
  sha256: string;
  pageNumber: number;
  boundingBox: BoundingBox | null;
  sourceLine: string | null;
  highlightEvidence: boolean;
};

const MAX_PDF_BYTES = 4 * 1024 * 1024;
const MAX_PDF_PAGES = 40;
const MAX_IMAGE_PIXELS = 16_777_216;

function isValidBoundingBox(box: BoundingBox | null): box is BoundingBox {
  if (!box) return false;
  return [box.x, box.y, box.width, box.height].every(Number.isFinite)
    && box.x >= 0
    && box.y >= 0
    && box.width > 0
    && box.height > 0
    && box.x + box.width <= 1.00001
    && box.y + box.height <= 1.00001;
}

async function digestHex(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export default function DraftPdfEvidenceViewer({
  documentId,
  fileName,
  sha256,
  pageNumber,
  boundingBox,
  sourceLine,
  highlightEvidence
}: Props) {
  const pdfRef = useRef<PdfDocumentProxy | null>(null);
  const highlightRef = useRef<HTMLDivElement | null>(null);
  const [pdfStatus, setPdfStatus] = useState<"loading" | "ready" | "error">("loading");
  const [renderStatus, setRenderStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [pageCount, setPageCount] = useState(0);
  const [pageImage, setPageImage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const requestedPage = Number.isInteger(pageNumber) && pageNumber > 0 ? pageNumber : 1;
  const highlightBox = isValidBoundingBox(boundingBox) ? boundingBox : null;

  useEffect(() => {
    let cancelled = false;
    let loadedPdf: PdfDocumentProxy | null = null;

    async function loadPdf() {
      setPdfStatus("loading");
      setRenderStatus("idle");
      setPageImage(null);
      setErrorMessage(null);
      setPageCount(0);
      pdfRef.current = null;

      try {
        const response = await fetch(
          "/api/documents/" + encodeURIComponent(documentId) + "/download?raw=1",
          { method: "GET", cache: "no-store", credentials: "same-origin" }
        );
        if (!response.ok) {
          throw new Error(response.status === 401 ? "AUTH_REQUIRED" : "SOURCE_UNAVAILABLE");
        }

        const buffer = await response.arrayBuffer();
        if (buffer.byteLength === 0 || buffer.byteLength > MAX_PDF_BYTES) {
          throw new Error("SOURCE_SIZE_INVALID");
        }

        const actualHash = await digestHex(buffer);
        if (actualHash !== sha256.trim().toLowerCase()) {
          throw new Error("SOURCE_HASH_MISMATCH");
        }

        const header = new TextDecoder("ascii").decode(
          new Uint8Array(buffer.slice(0, Math.min(buffer.byteLength, 1024)))
        );
        if (!header.includes("%PDF-")) throw new Error("SOURCE_FORMAT_INVALID");

        const unpdf = await import("unpdf");
        const pdf = await unpdf.getDocumentProxy(new Uint8Array(buffer), {
          maxImageSize: MAX_IMAGE_PIXELS
        });
        loadedPdf = pdf;

        if (pdf.numPages < 1 || pdf.numPages > MAX_PDF_PAGES) {
          throw new Error("SOURCE_PAGE_LIMIT");
        }
        if (cancelled) return;

        pdfRef.current = pdf;
        setPageCount(pdf.numPages);
        setPdfStatus("ready");
      } catch (error) {
        loadedPdf = null;
        if (!cancelled) {
          const code = error instanceof Error ? error.message : "SOURCE_UNAVAILABLE";
          const safeMessages: Record<string, string> = {
            AUTH_REQUIRED: "Your session has expired. Sign in again to inspect this source.",
            SOURCE_UNAVAILABLE: "The original PDF could not be retrieved. Refresh the workbench and try again.",
            SOURCE_SIZE_INVALID: "The source file is empty or exceeds the review viewer's 4 MB limit.",
            SOURCE_HASH_MISMATCH: "The source fingerprint does not match the stored SHA-256. Rendering has been blocked.",
            SOURCE_FORMAT_INVALID: "The stored file does not contain a valid PDF header.",
            SOURCE_PAGE_LIMIT: "The PDF page count is outside the supported 1–40 page review limit."
          };
          setErrorMessage(safeMessages[code] ?? "The PDF could not be safely rendered in this browser.");
          setPdfStatus("error");
        }
      }
    }

    void loadPdf();

    return () => {
      cancelled = true;
      if (pdfRef.current === loadedPdf) pdfRef.current = null;
    };
  }, [documentId, sha256]);

  useEffect(() => {
    const pdfDocumentRef = pdfRef.current;
    if (pdfStatus !== "ready" || pdfDocumentRef === null) return;
    const pdfDocument: PdfDocumentProxy = pdfDocumentRef;
    let cancelled = false;

    async function renderPage() {
      if (requestedPage > pageCount) {
        setPageImage(null);
        setRenderStatus("error");
        setErrorMessage("Stored evidence points to page " + requestedPage + ", but the verified PDF contains only " + pageCount + " page(s).");
        return;
      }

      setRenderStatus("loading");
      setPageImage(null);
      try {
        const unpdf = await import("unpdf");
        const rendered = await unpdf.renderPageAsImage(pdfDocument, requestedPage, {
          scale: 1.5,
          toDataURL: true
        });
        if (typeof rendered !== "string" || !rendered.startsWith("data:image/")) {
          throw new Error("PAGE_RENDER_FAILED");
        }
        if (!cancelled) {
          setPageImage(rendered);
          setRenderStatus("ready");
          setErrorMessage(null);
        }
      } catch {
        if (!cancelled) {
          setRenderStatus("error");
          setErrorMessage("This PDF page could not be rendered in the browser.");
        }
      }
    }

    void renderPage();
    return () => {
      cancelled = true;
    };
  }, [pdfStatus, requestedPage, pageCount, documentId]);

  useEffect(() => {
    if (!pageImage || !highlightEvidence || !highlightBox || !highlightRef.current) return;
    highlightRef.current.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
  }, [pageImage, highlightEvidence, highlightBox]);

  if (pdfStatus === "loading") {
    return <div className="workbench-pdf-message" role="status">Verifying the original PDF fingerprint and loading the source page…</div>;
  }

  if (pdfStatus === "error") {
    return (
      <div className="workbench-pdf-message" role="alert">
        <strong>Source preview unavailable</strong>
        <p>{errorMessage}</p>
        <a href={"/api/documents/" + encodeURIComponent(documentId) + "/download?inline=1"} target="_blank" rel="noreferrer">Open the original source in a new tab</a>
      </div>
    );
  }

  if (renderStatus === "error") {
    return (
      <div className="workbench-pdf-message" role="alert">
        <strong>Source page could not be rendered</strong>
        <p>{errorMessage}</p>
        <a href={"/api/documents/" + encodeURIComponent(documentId) + "/download?inline=1"} target="_blank" rel="noreferrer">Open the original source in a new tab</a>
      </div>
    );
  }

  if (renderStatus === "loading" || !pageImage) {
    return <div className="workbench-pdf-message" role="status">Rendering page {requestedPage} of {pageCount}…</div>;
  }

  return (
    <div className="workbench-pdf-rendered-page" aria-label={fileName + ", page " + requestedPage}>
      {sourceLine ? (
        <div className="workbench-pdf-source-line">
          <span>EXTRACTED SOURCE LINE</span>
          <strong>{sourceLine}</strong>
        </div>
      ) : null}
      <div className="workbench-pdf-image-stage">
        <img
          className="workbench-pdf-image"
          src={pageImage}
          alt={fileName + ", page " + requestedPage}
          draggable={false}
        />
        {highlightEvidence && highlightBox ? (
          <div
            ref={highlightRef}
            className="workbench-evidence-overlay"
            style={{
              left: (highlightBox.x * 100) + "%",
              top: (highlightBox.y * 100) + "%",
              width: (highlightBox.width * 100) + "%",
              height: (highlightBox.height * 100) + "%"
            }}
            aria-label="Exact source-line bounding box"
          />
        ) : null}
      </div>
      <div className="workbench-pdf-render-status" aria-live="polite">
        {highlightEvidence && highlightBox
          ? "Source fingerprint verified. The highlight is aligned to the rendered PDF page."
          : "Source fingerprint verified. No unique bounding box is available for this field."}
      </div>
    </div>
  );
}
