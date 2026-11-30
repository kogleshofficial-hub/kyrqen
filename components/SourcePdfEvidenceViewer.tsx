"use client";

import { getDocumentProxy } from "unpdf";
import { useEffect, useMemo, useRef, useState } from "react";

type BoundingBox = { x: number; y: number; width: number; height: number };
type Evidence = {
  page_number?: number | null;
  bounding_box?: BoundingBox | null;
  bounding_box_scope?: "source_line" | null;
  raw_snippet?: string | null;
  source_line?: string;
  line_number?: number;
};

type Props = {
  documentId: string;
  fileName: string;
  pageNumber?: number | null;
  evidence?: Evidence;
};

export default function SourcePdfEvidenceViewer({
  documentId,
  fileName,
  pageNumber = 1,
  evidence
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfRef = useRef<Awaited<ReturnType<typeof getDocumentProxy>> | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [documentReady, setDocumentReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pageSize, setPageSize] = useState({ width: 0, height: 0 });

  const requestedPage = typeof evidence?.page_number === "number"
    ? evidence.page_number
    : typeof pageNumber === "number" ? pageNumber : 1;
  const activePage = pageCount > 0
    ? Math.max(1, Math.min(requestedPage, pageCount))
    : Math.max(1, requestedPage);
  const box = evidence?.bounding_box ?? null;
  const hasUsableBox = Boolean(
    box
    && evidence?.bounding_box_scope === "source_line"
    && [box.x, box.y, box.width, box.height].every(Number.isFinite)
    && box.x >= 0 && box.y >= 0 && box.width > 0 && box.height > 0
  );

  useEffect(() => {
    let cancelled = false;
    let loadedPdf: Awaited<ReturnType<typeof getDocumentProxy>> | null = null;

    async function loadDocument() {
      setLoading(true);
      setError("");
      setDocumentReady(false);
      setPageCount(0);
      try {
        const response = await fetch("/api/documents/" + encodeURIComponent(documentId) + "/source", {
          method: "GET",
          cache: "no-store",
          credentials: "same-origin",
          headers: { Accept: "application/pdf" }
        });
        if (!response.ok) throw new Error(response.status === 401
          ? "Sign in again to inspect this private source."
          : "The private source PDF could not be loaded.");
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (bytes.length < 8 || bytes.length > 4 * 1024 * 1024
          || !new TextDecoder("latin1").decode(bytes.subarray(0, 1024)).includes("%PDF-")) {
          throw new Error("The source response is not a valid PDF.");
        }

        loadedPdf = await getDocumentProxy(bytes, {
          maxImageSize: 16_000_000,
          isOffscreenCanvasSupported: false,
          isImageDecoderSupported: false
        });
        if (cancelled) {
          await loadedPdf.destroy();
          return;
        }
        pdfRef.current = loadedPdf;
        setPageCount(loadedPdf.numPages);
        setDocumentReady(true);
      } catch (cause) {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : "The source PDF could not be opened.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadDocument();
    return () => {
      cancelled = true;
      const current = pdfRef.current;
      pdfRef.current = null;
      if (current) void current.destroy();
    };
  }, [documentId]);

  useEffect(() => {
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<unknown> } | null = null;

    async function renderPage() {
      const pdf = pdfRef.current;
      const canvas = canvasRef.current;
      if (!documentReady || !pdf || !canvas) return;
      setError("");

      try {
        const page = await pdf.getPage(activePage);
        if (cancelled) return;
        const viewport = page.getViewport({ scale: 1.35 });
        setPageSize({ width: viewport.width, height: viewport.height });
        const outputScale = Math.min(window.devicePixelRatio || 1, 2);
        const context = canvas.getContext("2d");
        if (!context) throw new Error("PDF canvas rendering is unavailable.");

        canvas.width = Math.ceil(viewport.width * outputScale);
        canvas.height = Math.ceil(viewport.height * outputScale);
        canvas.style.width = "100%";
        canvas.style.height = "100%";
        context.clearRect(0, 0, canvas.width, canvas.height);

        renderTask = page.render({
          canvasContext: context,
          viewport,
          transform: outputScale === 1
            ? undefined
            : [outputScale, 0, 0, outputScale, 0, 0]
        });
        await renderTask.promise;
      } catch (cause) {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : "The selected PDF page could not be rendered.");
        }
      }
    }

    void renderPage();
    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [activePage, documentReady]);

  const highlightStyle = useMemo(() => {
    if (!hasUsableBox || !box) return undefined;
    return {
      left: (box.x * 100) + "%",
      top: (box.y * 100) + "%",
      width: (box.width * 100) + "%",
      height: (box.height * 100) + "%"
    };
  }, [box, hasUsableBox]);

  return (
    <div className="source-pdf-viewer">
      <div className="source-pdf-toolbar">
        <strong>{fileName}</strong>
        <span>{pageCount ? "PAGE " + activePage + " / " + pageCount : "SOURCE PDF"}</span>
      </div>
      {loading ? (
        <div className="source-pdf-state" role="status">Loading private source PDF…</div>
      ) : null}
      {error ? (
        <div className="source-pdf-state source-pdf-error" role="alert">{error}</div>
      ) : null}
      {!loading && !error ? (
        <div className="source-pdf-scroll">
          <div
            className="source-pdf-page"
            style={pageSize.width > 0 && pageSize.height > 0
              ? { aspectRatio: pageSize.width + " / " + pageSize.height }
              : undefined}
          >
            <canvas ref={canvasRef} aria-label={"Page " + activePage + " of " + fileName} />
            {hasUsableBox && highlightStyle ? (
              <div className="source-pdf-highlight" style={highlightStyle} aria-label="Selected source-line bounding box">
                <span>FIELD SOURCE</span>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
      <div className="source-pdf-caption">
        {hasUsableBox
          ? "Highlighted region is the matched source line for the selected field."
          : evidence?.source_line
            ? "A source line was extracted, but a unique page-coordinate match was not resolved. No box is drawn."
            : "Select a field with a direct source match to display its page and bounding box."}
      </div>
    </div>
  );
}
