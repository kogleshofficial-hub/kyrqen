"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { getDocumentProxy, renderPageAsImage } from "unpdf";
import {
  MAX_PDF_PREVIEW_IMAGE_PIXELS,
  isEligiblePdfPreviewRecord,
  isNormalizedPdfBoundingBox,
  isSafePdfPreviewRenderSize,
  isSupportedPdfPreviewPageCount,
  matchesPdfPreviewRecordSize
} from "@/lib/extraction/pdfPreviewGuard";

type BoundingBox = { x: number; y: number; width: number; height: number };
type Props = {
  documentId: string;
  fileName: string;
  contentType: string;
  fileSize: number;
  sha256: string;
  pageNumber: number;
  totalPages: number | null;
  zoom: number;
  boundingBox: BoundingBox | null;
  highlight: boolean;
};
type PdfDocumentProxy = Awaited<ReturnType<typeof getDocumentProxy>>;

async function digestHex(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export default function SourcePdfViewer({
  documentId, fileName, contentType, fileSize, sha256,
  pageNumber, totalPages, zoom, boundingBox, highlight
}: Props) {
  const [pdf, setPdf] = useState<PdfDocumentProxy | null>(null);
  const [currentPage, setCurrentPage] = useState(pageNumber);
  const [imageSource, setImageSource] = useState<string | null>(null);
  const [imageSize, setImageSize] = useState<{ width: number; height: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const highlightRef = useRef<HTMLDivElement>(null);
  const safeBoundingBox = isNormalizedPdfBoundingBox(boundingBox) ? boundingBox : null;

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
      setCurrentPage(pageNumber);

      try {
        if (!isEligiblePdfPreviewRecord(contentType, fileSize)) {
          throw new Error("SOURCE_NOT_ELIGIBLE");
        }
        if (!/^[a-f0-9]{64}$/i.test(sha256.trim())) {
          throw new Error("SOURCE_FINGERPRINT_UNAVAILABLE");
        }

        const response = await fetch(
          "/api/documents/" + encodeURIComponent(documentId) + "/download?raw=1",
          {
            method: "GET",
            cache: "no-store",
            credentials: "same-origin",
            signal: controller.signal,
            headers: { Accept: "application/pdf" }
          }
        );
        if (!response.ok) {
          throw new Error(response.status === 401
            ? "AUTH_REQUIRED"
            : response.status === 404
              ? "SOURCE_UNAVAILABLE"
              : response.status === 415
                ? "SOURCE_NOT_ELIGIBLE"
                : "SOURCE_RETRIEVAL_FAILED");
        }

        const responseType = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
        if (responseType !== "application/pdf") throw new Error("SOURCE_FORMAT_INVALID");

        const buffer = await response.arrayBuffer();
        if (!matchesPdfPreviewRecordSize(buffer.byteLength, fileSize)) {
          throw new Error("SOURCE_SIZE_MISMATCH");
        }
        if (await digestHex(buffer) !== sha256.trim().toLowerCase()) {
          throw new Error("SOURCE_HASH_MISMATCH");
        }

        const header = new TextDecoder("ascii").decode(
          new Uint8Array(buffer.slice(0, Math.min(buffer.byteLength, 1024)))
        );
        if (!header.includes("%PDF-")) throw new Error("SOURCE_FORMAT_INVALID");

        loadedPdf = await getDocumentProxy(new Uint8Array(buffer), {
          maxImageSize: MAX_PDF_PREVIEW_IMAGE_PIXELS
        });
        if (!isSupportedPdfPreviewPageCount(loadedPdf.numPages)) {
          throw new Error("SOURCE_PAGE_LIMIT");
        }
        if (!active) return;
        setPdf(loadedPdf);
      } catch (error) {
        if (!active || (error instanceof Error && error.name === "AbortError")) return;
        const code = error instanceof Error ? error.message : "SOURCE_RETRIEVAL_FAILED";
        const safeMessages: Record<string, string> = {
          AUTH_REQUIRED: "Your session expired. Sign in again to inspect this source.",
          SOURCE_UNAVAILABLE: "This source is unavailable in your workspace.",
          SOURCE_NOT_ELIGIBLE: "This source is not an eligible PDF or it exceeds the preview size limit.",
          SOURCE_FINGERPRINT_UNAVAILABLE: "The source has no usable SHA-256 fingerprint. Open the original file for manual inspection.",
          SOURCE_SIZE_MISMATCH: "The source file size does not match its stored document record.",
          SOURCE_HASH_MISMATCH: "The PDF bytes do not match the recorded SHA-256 fingerprint. Rendering has been blocked.",
          SOURCE_FORMAT_INVALID: "The stored source does not contain a valid PDF response and header.",
          SOURCE_PAGE_LIMIT: "This PDF exceeds the evidence viewer's supported page limit.",
          SOURCE_RETRIEVAL_FAILED: "The private source PDF could not be retrieved."
        };
        setErrorMessage(safeMessages[code] ?? "The PDF could not be safely rendered in this browser.");
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadDocument();
    return () => {
      active = false;
      controller.abort();
    };
  }, [documentId, contentType, fileSize, sha256, pageNumber]);

  useEffect(() => {
    if (!pdf) return;
    const documentProxy = pdf as NonNullable<typeof pdf>;
    let active = true;

    async function renderSelectedPage() {
      setRendering(true);
      setImageSource(null);
      setImageSize(null);
      setErrorMessage(null);
      try {
        const safePageNumber = Math.max(1, Math.min(currentPage, documentProxy.numPages));
        const page = await documentProxy.getPage(safePageNumber);
        const viewport = page.getViewport({ scale: 1 });
        const scale = Math.max(1.25, Math.min(1.6, 1.25 * (zoom / 100)));
        if (!isSafePdfPreviewRenderSize(viewport.width, viewport.height, scale)) {
          throw new Error("PAGE_PIXEL_LIMIT");
        }
        const rendered = await renderPageAsImage(documentProxy, safePageNumber, { scale, toDataURL: true });
        if (typeof rendered !== "string") throw new Error("PAGE_RENDER_FAILED");
        if (!active) return;
        setImageSize({
          width: Math.max(1, Math.round(viewport.width * scale)),
          height: Math.max(1, Math.round(viewport.height * scale))
        });
        setImageSource(rendered);
      } catch (error) {
        if (active) {
          setErrorMessage(error instanceof Error && error.message === "PAGE_PIXEL_LIMIT"
            ? "This PDF page exceeds the safe rendering pixel limit."
            : "Kyrqen could not render this PDF page. Open the original source to inspect it.");
        }
      } finally {
        if (active) setRendering(false);
      }
    }

    void renderSelectedPage();
    return () => { active = false; };
  }, [pdf, currentPage, zoom]);

  const safePageNumber = pdf ? Math.max(1, Math.min(currentPage, pdf.numPages)) : Math.max(1, currentPage);
  const resolvedTotalPages = pdf?.numPages ?? totalPages;
  const highlightActive = Boolean(highlight && safeBoundingBox && safePageNumber === pageNumber);

  useEffect(() => {
    if (!highlightActive || !safeBoundingBox || !imageSource) return;
    highlightRef.current?.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
  }, [safeBoundingBox, highlightActive, imageSource, safePageNumber]);

  return (
    <div className="source-pdf-viewer" aria-label={"Rendered source PDF page " + safePageNumber}>
      {loading ? <div className="source-pdf-state" role="status">Verifying private PDF fingerprint…</div> : null}
      {rendering && !loading ? <div className="source-pdf-render-state" role="status">Rendering page {safePageNumber}…</div> : null}
      {errorMessage ? (
        <div className="source-pdf-state source-pdf-state-error" role="alert">
          <strong>Source preview unavailable</strong>
          <span>{errorMessage}</span>
          <a href={"/api/documents/" + encodeURIComponent(documentId) + "/download"} rel="noreferrer">Open original file</a>
        </div>
      ) : null}
      {imageSource && imageSize ? (
        <div className="source-pdf-page" style={{ aspectRatio: imageSize.width + " / " + imageSize.height }}>
          <Image src={imageSource} alt={fileName + ", page " + safePageNumber} width={imageSize.width} height={imageSize.height} unoptimized draggable={false} priority style={{ display: "block", width: "100%", height: "auto" }} />
          {highlightActive && safeBoundingBox ? (
            <div
              ref={highlightRef}
              className="workbench-evidence-overlay"
              style={{
                left: (safeBoundingBox.x * 100) + "%",
                top: (safeBoundingBox.y * 100) + "%",
                width: (safeBoundingBox.width * 100) + "%",
                height: (safeBoundingBox.height * 100) + "%"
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
      <div className="review-evidence-footnote">
        {highlightActive
          ? "The highlighted evidence box is normalized to the source page. PDF bytes were SHA-256 verified before rendering."
          : "No unique source box is available for this field. Inspect the original page; no highlight coordinates are inferred."}
      </div>
    </div>
  );
}
