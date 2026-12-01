"use client";

/* eslint-disable @next/next/no-img-element -- Page previews are generated in memory by PDF.js. */
import { useEffect, useRef, useState } from "react";

type BoundingBox = { x: number; y: number; width: number; height: number };
type UnpdfModule = typeof import("unpdf");
type PdfDocumentProxy = Awaited<ReturnType<UnpdfModule["getDocumentProxy"]>>;

type Props = {
  documentId: string;
  fileName: string;
  contentType: string;
  sha256: string;
  pageNumber: number | null;
  boundingBox: BoundingBox | null;
  sourceLine: string | null;
};

const MAX_PDF_BYTES = 4 * 1024 * 1024;
const MAX_PDF_PAGES = 40;
const MAX_IMAGE_PIXELS = 16_777_216;

function isValidBoundingBox(box: BoundingBox | null): box is BoundingBox {
  if (!box) return false;
  const values = [box.x, box.y, box.width, box.height];
  return values.every(Number.isFinite)
    && box.x >= 0 && box.y >= 0
    && box.width > 0 && box.height > 0
    && box.x + box.width <= 1.00001
    && box.y + box.height <= 1.00001;
}

async function digestHex(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function SourcePdfEvidenceViewer({
  documentId, fileName, contentType, sha256, pageNumber, boundingBox, sourceLine
}: Props) {
  const pdfRef = useRef<PdfDocumentProxy | null>(null);
  const highlightRef = useRef<HTMLDivElement | null>(null);
  const highlightBox = isValidBoundingBox(boundingBox) && typeof pageNumber === "number" ? boundingBox : null;
  const hasBoundingBox = highlightBox !== null;

  const [pdfStatus, setPdfStatus] = useState<"loading" | "ready" | "error" | "unsupported">("loading");
  const [renderStatus, setRenderStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [pageCount, setPageCount] = useState(0);
  const [manualPage, setManualPage] = useState<{ targetPage: number; page: number } | null>(null);
  const [manualZoom, setManualZoom] = useState<number | null>(null);
  const [pageImage, setPageImage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const requestedPage = typeof pageNumber === "number" && pageNumber > 0 ? pageNumber : 1;
  const activePage = Math.min(
    Math.max(manualPage?.targetPage === requestedPage ? manualPage.page : requestedPage, 1),
    pageCount > 0 ? pageCount : MAX_PDF_PAGES
  );
  const zoom = manualZoom ?? (hasBoundingBox ? 1.25 : 1);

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

      if (contentType.toLowerCase() !== "application/pdf") {
        setPdfStatus("unsupported");
        setErrorMessage("This source is not stored as a PDF. Open the original file to inspect it.");
        return;
      }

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

        if (await digestHex(buffer) !== sha256.trim().toLowerCase()) {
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

        if (cancelled) {
          await pdf.destroy();
          return;
        }

        pdfRef.current = pdf;
        setPageCount(pdf.numPages);
        setPdfStatus("ready");
      } catch (error) {
        if (loadedPdf) {
          await loadedPdf.destroy().catch(() => undefined);
          loadedPdf = null;
        }
        if (!cancelled) {
          const code = error instanceof Error ? error.message : "SOURCE_UNAVAILABLE";
          const safeMessages: Record<string, string> = {
            AUTH_REQUIRED: "Your session has expired. Sign in again to inspect this source.",
            SOURCE_UNAVAILABLE: "The original PDF could not be retrieved. Refresh the workbench and try again.",
            SOURCE_SIZE_INVALID: "The source file is empty or exceeds the review viewer's size limit.",
            SOURCE_HASH_MISMATCH: "The source fingerprint does not match the stored SHA-256. Rendering has been blocked.",
            SOURCE_FORMAT_INVALID: "The stored file does not contain a valid PDF header.",
            SOURCE_PAGE_LIMIT: "The PDF page count is outside the supported review limit."
          };
          setErrorMessage(safeMessages[code] ?? "The PDF could not be safely rendered in this browser.");
          setPdfStatus("error");
        }
      }
    }

    void loadPdf();

    return () => {
      cancelled = true;
      if (loadedPdf) void loadedPdf.destroy().catch(() => undefined);
      if (pdfRef.current === loadedPdf) pdfRef.current = null;
    };
  }, [documentId, contentType, sha256]);

  useEffect(() => {
    const pdf = pdfRef.current;
    if (!pdf || pdfStatus !== "ready") return;
    let cancelled = false;

    async function renderPage() {
      setRenderStatus("loading");
      setPageImage(null);
      try {
        const unpdf = await import("unpdf");
        const rendered = await unpdf.renderPageAsImage(pdf, activePage, {
          scale: 1.5,
          toDataURL: true
        });
        if (typeof rendered !== "string") throw new Error("PAGE_RENDER_FAILED");
        if (!cancelled) {
          setPageImage(rendered);
          setRenderStatus("ready");
        }
      } catch {
        if (!cancelled) setRenderStatus("error");
      }
    }

    void renderPage();
    return () => { cancelled = true; };
  }, [pdfStatus, activePage, documentId]);

  useEffect(() => {
    if (!pageImage || !hasBoundingBox || !highlightRef.current) return;
    highlightRef.current.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
  }, [pageImage, hasBoundingBox, zoom, boundingBox]);

  function adjustZoom(direction: -1 | 1) {
    setManualZoom(Math.min(2.25, Math.max(0.75, Number((zoom + direction * 0.25).toFixed(2)))));
  }

  return (
    <div className="review-pdf-viewer" aria-label={"Evidence viewer for " + fileName}>
      <div className="review-pdf-toolbar">
        <div className="review-pdf-page-indicator">
          {pdfStatus === "ready" ? <span>PAGE {activePage} / {pageCount}</span> : <span>{pdfStatus === "loading" ? "VERIFYING SOURCE" : "SOURCE PREVIEW"}</span>}
          {hasBoundingBox ? <strong>VISUAL EVIDENCE FOUND</strong> : <small>NO UNIQUE BOX RESOLVED</small>}
        </div>
        <div className="review-pdf-controls">
          <button type="button" onClick={() => setManualPage({ targetPage: requestedPage, page: Math.max(1, activePage - 1) })} disabled={pdfStatus !== "ready" || activePage <= 1} aria-label="Previous page">− Page</button>
          <button type="button" onClick={() => setManualPage({ targetPage: requestedPage, page: Math.min(pageCount, activePage + 1) })} disabled={pdfStatus !== "ready" || activePage >= pageCount} aria-label="Next page">+ Page</button>
          <button type="button" onClick={() => adjustZoom(-1)} disabled={zoom <= 0.75} aria-label="Zoom out">−</button>
          <span>{Math.round(zoom * 100)}%</span>
          <button type="button" onClick={() => adjustZoom(1)} disabled={zoom >= 2.25} aria-label="Zoom in">+</button>
          <button type="button" onClick={() => setManualZoom(1)} aria-label="Fit page">Fit</button>
        </div>
      </div>

      {sourceLine ? (
        <div className="review-pdf-source-line" title={sourceLine}>
          <span>EXTRACTED SOURCE LINE</span>
          <strong>{sourceLine}</strong>
        </div>
      ) : null}

      <div className="review-pdf-stage">
        {pdfStatus === "loading" ? (
          <div className="review-pdf-message" role="status">Verifying the original PDF fingerprint and loading the page…</div>
        ) : pdfStatus === "unsupported" || pdfStatus === "error" ? (
          <div className="review-pdf-message" role="alert">
            <strong>Source preview unavailable</strong>
            <p>{errorMessage}</p>
            <a href={"/api/documents/" + encodeURIComponent(documentId) + "/download?inline=1"} target="_blank" rel="noreferrer">Open the original source in a new tab</a>
          </div>
        ) : renderStatus === "loading" || !pageImage ? (
          <div className="review-pdf-message" role="status">Rendering page {activePage}…</div>
        ) : renderStatus === "error" ? (
          <div className="review-pdf-message" role="alert">This PDF page could not be rendered. Open the original source in a new tab.</div>
        ) : (
          <div className="review-pdf-page" style={{ width: (zoom * 100) + "%" }}>
            <img className="review-pdf-page-image" src={pageImage} alt={fileName + ", page " + activePage} draggable={false}/>
            {hasBoundingBox && pageNumber === activePage ? (
              <div
                ref={highlightRef}
                className="review-pdf-highlight"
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
        )}
      </div>

      <div className="review-pdf-viewer-footnote">
        {hasBoundingBox
          ? "The highlighted outline is normalized to the rendered page's top-left coordinates. Source bytes were SHA-256 verified before rendering."
          : "No unique visual match was stored for this field. The original PDF is shown for manual inspection; no coordinates have been guessed."}
      </div>
    </div>
  );
}
