export const DEFAULT_KYRQEN_EXTRACTION_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const DEFAULT_CLOUDFLARE_ACCOUNT_ID = "223ebc9411739c8d6ad01d2f511d249b";

export type CloudflareChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export function getCloudflareAiConfig(modelOverride?: string) {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim() || DEFAULT_CLOUDFLARE_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim() ?? "";
  const model = (modelOverride ?? process.env.KYRQEN_EXTRACTION_MODEL ?? process.env.AERO_MODEL ?? DEFAULT_KYRQEN_EXTRACTION_MODEL).trim();

  // Keep this integration on Cloudflare-hosted Workers AI models only.
  // Do not permit a third-party provider model identifier here.
  if (!/^[a-f0-9]{32}$/i.test(accountId) || !apiToken || !model.startsWith("@cf/")) {
    return null;
  }

  return {
    accountId,
    apiToken,
    model,
    apiBaseUrl: `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai`
  };
}

export function cloudflareAuthHeaders(apiToken: string) {
  return {
    Authorization: `Bearer ${apiToken}`
  };
}

export async function cloudflareErrorMessage(response: Response) {
  const raw = await response.text().catch(() => "");
  let providerMessage = "";

  try {
    const payload = JSON.parse(raw) as {
      errors?: Array<{ message?: string; code?: number }>;
      error?: string | { message?: string };
    };
    providerMessage = [
      ...(payload.errors ?? []).map((item) => item.message ?? ""),
      typeof payload.error === "string" ? payload.error : payload.error?.message ?? ""
    ].filter(Boolean).join(" ");
  } catch {
    providerMessage = raw;
  }

  if (/quota|neuron|daily limit|daily free allocation|free allocation|account limited|usage limit|exceeded.*limit|limit.*exceeded/i.test(providerMessage)) {
    return "The free daily AI allowance has been reached. No automatic paid upgrade is enabled. Try again after the daily reset.";
  }
  if (response.status === 403 && /5035|workers paid|paid plan/i.test(providerMessage)) {
    return "The selected AI model is not available on the Cloudflare Free plan. Choose a model that is eligible for the Free plan; Kyrqen will not upgrade the account automatically.";
  }
  if (response.status === 401 || response.status === 403) {
    return "Cloudflare rejected the Workers AI credentials or permissions. Check the account ID and Workers AI API token.";
  }
  if (response.status === 404 || response.status === 410) {
    return "The configured Workers AI model is unavailable. Check the model ID in the server environment.";
  }
  if (response.status === 429 || response.status === 503) {
    return "Cloudflare Workers AI is temporarily busy or rate-limited. Try again shortly.";
  }
  if (response.status === 413) {
    return "The document or AI request is too large for the current service limit.";
  }

  return "Cloudflare Workers AI returned an error. Check the server logs and Workers AI account status.";
}

export function cloudflareChatCompletionsUrl(apiBaseUrl: string) {
  return apiBaseUrl + "/v1/chat/completions";
}
