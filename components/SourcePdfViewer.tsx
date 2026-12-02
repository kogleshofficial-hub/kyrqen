"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { getDocumentProxy, renderPageAsImage } from "unpdf";

type BoundingBox = { x: number; y: number; width: number; height: number };
type Props = {
  documentId: string;
  fileName: string;
  pageNumber: number;
  totalPages: number | null;
  zoom: number;
  boundingBox: BoundingBox | null;
  highlight: boolean;
};
type PdfDocumentProxy = Awaited<ReturnType<typeof getDocumentProxy>>;

export default function SourcePdfViewer({
  documentId, fileName, pageNumber, totalPages, zoom, boundingBox, highlight
}: Props) {
  const [pdf, setPdf] = useState<PdfDocumentProxy | null>(null);
  const [currentPage, setCurrentPage] = useState(pageNumber);
  const [imageSource, setImageSource] = useState<string | null>(null);
  const [imageSize, setImageSize] = useState<{ width: number; height: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const highlightRef = useRef<HTMLDivElement>(null);

  useEffect(() => setCurrentPage(Math.max(1, pageNumber)), [documentId, pageNumber]);

  useEffect(() => {
    let active = true;
    let loadedPdf: PdfDocumentProxy | null = null;
    const controller = new AbortController();

    async function loadDocument() {
      setLoading(true);
      setRendering(false);
      setErrorMessage(null);
      setImageSource(null);
      setImageSize(null);
      setPdf(null);
      try {
        const response = await fetch(
          "/api/documents/" + encodeURIComponent(documentId) + "/download?inline=1",
          { method: "GET", cache: "no-store", credentials: "same-origin", signal: controller.signal, headers: { Accept: "application/pdf" } }
        );
        if (!response.ok) {
          throw new Error(response.status === 401
            ? "Your session expired. Sign in again to inspect this source."
            : response.status === 404
              ? "This source is unavailable in your workspace."
              : "The private source PDF could not be loaded.");
        }
        const buffer = await response.arrayBuffer();
        if (buffer.byteLength < 8 || !new TextDecoder().decode(buffer.slice(0, 1024)).includes("%PDF-")) {
          throw new Error("The source endpoint did not return a valid PDF.");
        }
        loadedPdf = await getDocumentProxy(new Uint8Array(buffer));
        if (!active) {
          await loadedPdf.destroy();
          loadedPdf = null;
          return;
        }
        setPdf(loadedPdf);
      } catch (error) {
        if (!active || (error instanceof Error && error.name === "AbortError")) return;
        setErrorMessage(error instanceof Error ? error.message : "The source PDF could not be opened.");
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadDocument();
    return () => {
      active = false;
      controller.abort();
      if (loadedPdf) void loadedPdf.destroy();
    };
  }, [documentId]);

  useEffect(() => {
    const documentProxy = pdf;
    if (!documentProxy) return;
    let active = true;
    setRendering(true);
    setImageSource(null);
    setImageSize(null);
    setErrorMessage(null);

    async function renderSelectedPage() {
      try {
        const safePageNumber = Math.max(1, Math.min(currentPage, documentProxy.numPages));
        const page = await documentProxy.getPage(safePageNumber);
        const viewport = page.getViewport({ scale: 1 });
        const scale = Math.max(1.25, Math.min(1.6, 1.25 * (zoom / 100)));
        const rendered = await renderPageAsImage(documentProxy, safePageNumber, { scale, toDataURL: true });
        if (!active) return;
        setImageSize({
          width: Math.max(1, Math.round(viewport.width * scale)),
          height: Math.max(1, Math.round(viewport.height * scale))
        });
        setImageSource(rendered);
      } catch {
        if (active) setErrorMessage("Kyrqen could not render this PDF page. Use the original source download to inspect it.");
      } finally {
        if (active) setRendering(false);
      }
    }

    void renderSelectedPage();
    return () => { active = false; };
  }, [pdf, currentPage, zoom]);

  const safePageNumber = pdf ? Math.max(1, Math.min(currentPage, pdf.numPages)) : Math.max(1, currentPage);
  const resolvedTotalPages = pdf?.numPages ?? totalPages;
  const highlightActive = Boolean(highlight && boundingBox && safePageNumber === pageNumber);

  useEffect(() => {
    if (!highlightActive || !boundingBox || !imageSource) return;
    highlightRef.current?.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
  }, [boundingBox, highlightActive, imageSource, safePageNumber]);

  return (
    <div className="source-pdf-viewer" aria-label={"Rendered source PDF page " + safePageNumber}>
      {loading ? <div className="source-pdf-state" role="status">Loading private source PDF…</div> : null}
      {rendering && !loading ? <div className="source-pdf-render-state" role="status">Rendering page {safePageNumber}…</div> : null}
      {errorMessage ? (
        <div className="source-pdf-state source-pdf-state-error" role="alert">
          <strong>Source preview unavailable</strong>
          <span>{errorMessage}</span>
          <a href={"/api/documents/" + encodeURIComponent(documentId) + "/download"} rel="noreferrer">Open original PDF</a>
        </div>
      ) : null}
      {imageSource && imageSize ? (
        <div className="source-pdf-page" style={{ aspectRatio: imageSize.width + " / " + imageSize.height }}>
          <Image src={imageSource} alt={fileName + ", page " + safePageNumber} width={imageSize.width} height={imageSize.height} unoptimized draggable={false} priority style={{ display: "block", width: "100%", height: "auto" }} />
          {highlightActive && boundingBox ? (
            <div
              ref={highlightRef}
              className="workbench-evidence-overlay"
              style={{
                left: (boundingBox.x * 100) + "%",
                top: (boundingBox.y * 100) + "%",
                width: (boundingBox.width * 100) + "%",
                height: (boundingBox.height * 100) + "%"
              }}
              aria-label="Selected extracted field source bounding box"
            />
          ) : null}
        </div>
      ) : null}
      {!loading && !rendering && !errorMessage && !imageSource ? (
        <div className="source-pdf-state" role="status">No rendered page is available.</div>
      ) : null}
      {resolvedTotalPages && resolvedTotalPages > 0 ? (
        <div className="source-pdf-navigation" aria-label="PDF page navigation">
          <button type="button" onClick={() => setCurrentPage(Math.max(1, safePageNumber - 1))} disabled={safePageNumber <= 1}>Previous page</button>
          <span>Page {safePageNumber} of {resolvedTotalPages}</span>
          <button type="button" onClick={() => setCurrentPage(Math.min(resolvedTotalPages, safePageNumber + 1))} disabled={safePageNumber >= resolvedTotalPages}>Next page</button>
        </div>
      ) : null}
    </div>
  );
}
