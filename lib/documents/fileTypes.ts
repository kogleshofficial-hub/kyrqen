export const SUPPORTED_DOCUMENT_EXTENSIONS = [".pdf", ".jpg", ".jpeg", ".png", ".webp"] as const;

const SUPPORTED_DOCUMENT_FILENAME = /\.(?:pdf|jpe?g|png|webp)$/i;

export function hasSupportedDocumentExtension(fileName: string): boolean {
  return typeof fileName === "string" && SUPPORTED_DOCUMENT_FILENAME.test(fileName.trim());
}
