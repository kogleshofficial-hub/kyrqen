export type AzureLayoutPage = {
  page_number: number;
  width: number;
  height: number;
  items: Array<{
    str: string;
    x: number;
    y: number;
    width: number;
    height: number;
    fontSize?: number;
  }>;
};

export type AzureLayoutResult = {
  text: string;
  pages: AzureLayoutPage[];
  pageCount: number;
  provider: "azure_document_intelligence_layout";
};

type AzureLine = {
  content?: unknown;
  polygon?: unknown;
};

type AzurePage = {
  pageNumber?: unknown;
  width?: unknown;
  height?: unknown;
  lines?: unknown;
};

type AzureAnalyzeResponse = {
  status?: unknown;
  error?: { message?: unknown };
  analyzeResult?: {
    content?: unknown;
    pages?: unknown;
  };
};

const API_VERSION = "2024-11-30";
const MAX_POLL_ATTEMPTS = 6;
const POLL_INTERVAL_MS = 3000;
const MAX_LAYOUT_TEXT = 32_000;

function configuredEndpoint(): URL | null {
  const endpoint = process.env.AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT?.trim();
  const key = process.env.AZURE_DOCUMENT_INTELLIGENCE_KEY?.trim();
  if (!endpoint || !key) return null;

  const url = new URL(endpoint);
  if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    throw new Error("Azure Document Intelligence endpoint must use HTTPS.");
  }
  url.pathname = url.pathname.replace(/\/+$/, "");
  return url;
}

function polygonBounds(value: unknown): { x: number; y: number; width: number; height: number } | null {
  if (!Array.isArray(value) || value.length < 6 || value.length % 2 !== 0) return null;
  const numbers = value.map(Number);
  if (!numbers.every(Number.isFinite)) return null;
  const xs = numbers.filter((_item, index) => index % 2 === 0);
  const ys = numbers.filter((_item, index) => index % 2 === 1);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  const right = Math.max(...xs);
  const bottom = Math.max(...ys);
  if (right <= x || bottom <= y) return null;
  return { x, y, width: right - x, height: bottom - y };
}

export function parseAzureLayoutPages(value: unknown): AzureLayoutPage[] {
  if (!Array.isArray(value)) return [];
  return value.map((rawPage, index) => {
    const page = rawPage as AzurePage;
    const pageNumber = Number(page.pageNumber ?? index + 1);
    const width = Number(page.width);
    const height = Number(page.height);
    if (!Number.isInteger(pageNumber) || pageNumber < 1
      || !Number.isFinite(width) || width <= 0
      || !Number.isFinite(height) || height <= 0) {
      throw new Error("Azure Document Intelligence returned invalid page dimensions.");
    }

    const rawLines = Array.isArray(page.lines) ? page.lines as AzureLine[] : [];
    let unpositionedLine = 0;
    const items = rawLines.flatMap((line) => {
      const str = typeof line.content === "string" ? line.content.trim() : "";
      if (!str) return [];
      const bounds = polygonBounds(line.polygon);
      if (bounds) return [{ str, ...bounds }];
      unpositionedLine += 1;
      return [{
        str,
        x: 0,
        y: Math.min(height - 1, unpositionedLine),
        width: 0,
        height: 0
      }];
    });

    return { page_number: pageNumber, width, height, items };
  }).sort((left, right) => left.page_number - right.page_number);
}

function operationUrlFrom(response: Response, configured: URL): URL {
  const location = response.headers.get("operation-location");
  if (!location) throw new Error("Azure Document Intelligence did not return an operation URL.");
  const operationUrl = new URL(location, configured);
  if (operationUrl.origin !== configured.origin || operationUrl.protocol !== configured.protocol) {
    throw new Error("Azure Document Intelligence returned an unexpected operation URL.");
  }
  if (!operationUrl.pathname.includes("/documentModels/")) {
    throw new Error("Azure Document Intelligence returned an invalid operation URL.");
  }
  return operationUrl;
}

async function readJson(response: Response): Promise<AzureAnalyzeResponse> {
  const payload = await response.json().catch(() => null);
  if (!payload || typeof payload !== "object") {
    throw new Error("Azure Document Intelligence returned an invalid JSON response.");
  }
  return payload as AzureAnalyzeResponse;
}

export function isAzureDocumentIntelligenceConfigured(): boolean {
  return Boolean(
    process.env.AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT?.trim()
    && process.env.AZURE_DOCUMENT_INTELLIGENCE_KEY?.trim()
  );
}

export async function analyzeScannedFreightPdfWithAzure(
  bytes: Uint8Array
): Promise<AzureLayoutResult> {
  const endpoint = configuredEndpoint();
  const key = process.env.AZURE_DOCUMENT_INTELLIGENCE_KEY?.trim();
  if (!endpoint || !key) {
    throw new Error("Azure Document Intelligence is not configured.");
  }

  const analyzeUrl = new URL(
    endpoint.toString().replace(/\/+$/, "")
      + "/documentintelligence/documentModels/prebuilt-layout:analyze"
  );
  analyzeUrl.searchParams.set("api-version", API_VERSION);
  analyzeUrl.searchParams.set("stringIndexType", "utf16CodeUnit");

  const requestBytes = Buffer.from(bytes);
  const body = requestBytes.buffer.slice(
    requestBytes.byteOffset,
    requestBytes.byteOffset + requestBytes.byteLength
  ) as ArrayBuffer;

  const submit = await fetch(analyzeUrl, {
    method: "POST",
    headers: {
      "Ocp-Apim-Subscription-Key": key,
      "Content-Type": "application/pdf"
    },
    body,
    cache: "no-store",
    signal: AbortSignal.timeout(20_000)
  });

  if (submit.status !== 202 && !submit.ok) {
    const error = await readJson(submit).catch(() => ({} as AzureAnalyzeResponse));
    const detail = typeof error.error?.message === "string" ? error.error.message : "service rejected the document";
    throw new Error("Azure Document Intelligence HTTP " + submit.status + ": " + detail.slice(0, 300));
  }

  let result: AzureAnalyzeResponse;
  if (submit.status === 202) {
    const operationUrl = operationUrlFrom(submit, endpoint);
    result = {};
    let completed = false;

    for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
      const poll = await fetch(operationUrl, {
        method: "GET",
        headers: { "Ocp-Apim-Subscription-Key": key },
        cache: "no-store",
        signal: AbortSignal.timeout(10_000)
      });

      if (!poll.ok) {
        throw new Error("Azure Document Intelligence status check failed with HTTP " + poll.status + ".");
      }

      result = await readJson(poll);
      const status = typeof result.status === "string" ? result.status.toLowerCase() : "";
      if (status === "succeeded") {
        completed = true;
        break;
      }
      if (status === "failed") {
        const detail = typeof result.error?.message === "string" ? result.error.message : "analysis failed";
        throw new Error("Azure Document Intelligence failed: " + detail.slice(0, 300));
      }
    }

    if (!completed) {
      throw new Error("Azure Document Intelligence analysis timed out. Retry the document from the review queue.");
    }
  } else {
    result = await readJson(submit);
  }

  const text = typeof result.analyzeResult?.content === "string"
    ? result.analyzeResult.content.replace(/\u0000/g, "").trim()
    : "";
  if (!text || text.length < 20) {
    throw new Error("Azure Document Intelligence returned no readable text.");
  }
  if (text.length > MAX_LAYOUT_TEXT) {
    throw new Error("OCR_TEXT_LIMIT: Azure OCR output exceeds the 32,000 character review limit.");
  }

  const pages = parseAzureLayoutPages(result.analyzeResult?.pages);
  if (!pages.length) {
    throw new Error("Azure Document Intelligence returned no page-level layout evidence.");
  }

  return {
    text,
    pages,
    pageCount: pages.length,
    provider: "azure_document_intelligence_layout"
  };
}
