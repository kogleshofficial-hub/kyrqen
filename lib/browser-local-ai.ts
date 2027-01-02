"use client";

export type BrowserAIMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type BrowserAIProgress = {
  status?: string;
  file?: string;
  progress?: number;
  loaded?: number;
  total?: number;
};

type CacheEntry = {
  body: ArrayBuffer;
  headers: Array<[string, string]>;
  status: number;
  statusText: string;
};

type CacheRequest = RequestInfo | URL;

function requestUrl(request: CacheRequest): string {
  if (typeof request === "string") return new URL(request, window.location.href).toString();
  if (request instanceof URL) return request.toString();
  return request.url;
}

class IndexedDBModelCache {
  private database: Promise<IDBDatabase | null> | null = null;
  private readonly fallbackName = "kyrqen-transformers-model-cache";

  private openDatabase(): Promise<IDBDatabase | null> {
    if (this.database) return this.database;

    this.database = new Promise(resolve => {
      if (typeof window === "undefined" || !("indexedDB" in window)) {
        resolve(null);
        return;
      }

      try {
        const request = window.indexedDB.open("kyrqen-browser-ai", 1);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains("model-files")) {
            db.createObjectStore("model-files");
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
        request.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });

    return this.database;
  }

  private async fallbackCache(): Promise<Cache | null> {
    if (typeof window === "undefined" || !("caches" in window)) return null;
    try {
      return await window.caches.open(this.fallbackName);
    } catch {
      return null;
    }
  }

  async match(request: CacheRequest): Promise<Response | undefined> {
    const key = requestUrl(request);
    const db = await this.openDatabase();

    if (db) {
      try {
        const entry = await new Promise<CacheEntry | undefined>((resolve, reject) => {
          const transaction = db.transaction("model-files", "readonly");
          const get = transaction.objectStore("model-files").get(key);
          get.onsuccess = () => resolve(get.result as CacheEntry | undefined);
          get.onerror = () => reject(get.error);
        });
        if (entry) {
          return new Response(entry.body.slice(0), {
            status: entry.status,
            statusText: entry.statusText,
            headers: entry.headers
          });
        }
      } catch {
        // Use the browser cache when IndexedDB is unavailable.
      }
    }

    const fallback = await this.fallbackCache();
    if (!fallback) return undefined;
    try {
      return (await fallback.match(key)) ?? undefined;
    } catch {
      return undefined;
    }
  }

  async put(request: CacheRequest, response: Response): Promise<void> {
    const key = requestUrl(request);
    const copy = response.clone();
    const entry: CacheEntry = {
      body: await copy.arrayBuffer(),
      headers: Array.from(copy.headers.entries()),
      status: copy.status,
      statusText: copy.statusText
    };
    const db = await this.openDatabase();

    if (db) {
      try {
        await new Promise<void>((resolve, reject) => {
          const transaction = db.transaction("model-files", "readwrite");
          transaction.objectStore("model-files").put(entry, key);
          transaction.oncomplete = () => resolve();
          transaction.onerror = () => reject(transaction.error);
          transaction.onabort = () => reject(transaction.error);
        });
        return;
      } catch {
        // Fall back to Cache Storage if the browser blocks IndexedDB writes.
      }
    }

    const fallback = await this.fallbackCache();
    if (fallback) {
      try {
        await fallback.put(key, new Response(entry.body.slice(0), {
          status: entry.status,
          statusText: entry.statusText,
          headers: entry.headers
        }));
      } catch {
        // The model loader will report a download error if no cache is available.
      }
    }
  }

  async delete(request: CacheRequest): Promise<boolean> {
    const key = requestUrl(request);
    const db = await this.openDatabase();
    let deleted = false;
    if (db) {
      try {
        await new Promise<void>((resolve, reject) => {
          const transaction = db.transaction("model-files", "readwrite");
          transaction.objectStore("model-files").delete(key);
          transaction.oncomplete = () => resolve();
          transaction.onerror = () => reject(transaction.error);
          transaction.onabort = () => reject(transaction.error);
        });
        deleted = true;
      } catch {
        // Try Cache Storage below.
      }
    }
    const fallback = await this.fallbackCache();
    if (fallback) {
      try {
        deleted = (await fallback.delete(key)) || deleted;
      } catch {
        // Ignore cache cleanup errors.
      }
    }
    return deleted;
  }

  async keys(): Promise<Request[]> {
    const db = await this.openDatabase();
    if (db) {
      try {
        const urls = await new Promise<string[]>((resolve, reject) => {
          const transaction = db.transaction("model-files", "readonly");
          const request = transaction.objectStore("model-files").getAllKeys();
          request.onsuccess = () => resolve(request.result.map(String));
          request.onerror = () => reject(request.error);
        });
        return urls.map(url => new Request(url));
      } catch {
        // Try Cache Storage below.
      }
    }
    const fallback = await this.fallbackCache();
    if (!fallback) return [];
    try {
      return Array.from(await fallback.keys());
    } catch {
      return [];
    }
  }
}

type GeneratedMessage = { role?: string; content?: unknown };
type GenerationOutput = {
  generated_text?: string | GeneratedMessage[];
};

type TextGenerator = ((
  messages: BrowserAIMessage[],
  options: {
    max_new_tokens: number;
    temperature: number;
    do_sample: boolean;
    return_full_text: boolean;
    streamer?: unknown;
  }
) => Promise<GenerationOutput[]>) & { tokenizer: unknown };

type TransformersModule = {
  TextStreamer: new (
    tokenizer: unknown,
    options: { skip_prompt: boolean; skip_special_tokens: boolean; callback_function: (text: string) => void }
  ) => unknown;
  env: {
    useBrowserCache?: boolean;
    useCustomCache?: boolean;
    useFSCache?: boolean;
    customCache?: IndexedDBModelCache;
  };
  pipeline: (
    task: "text-generation",
    model: string,
    options: {
      dtype: "q4";
      device: "webgpu" | "wasm";
      progress_callback: (progress: BrowserAIProgress) => void;
    }
  ) => Promise<TextGenerator>;
};

const MODEL_ID = "onnx-community/Qwen2.5-0.5B-Instruct";
const modelCache = new IndexedDBModelCache();
let generator: TextGenerator | null = null;
let generatorPromise: Promise<TextGenerator> | null = null;

async function loadGenerator(onProgress: (progress: BrowserAIProgress) => void): Promise<TextGenerator> {
  if (generator) return generator;
  if (generatorPromise) return generatorPromise;

  const task = (async () => {
    onProgress({ status: "Loading local browser AI...", progress: 0 });
    const transformers = await import("@huggingface/transformers") as unknown as TransformersModule;
    transformers.env.useBrowserCache = false;
    transformers.env.useCustomCache = true;
    transformers.env.useFSCache = false;
    transformers.env.customCache = modelCache;

    try {
      await navigator.storage?.persist?.();
    } catch {
      // Persistent storage is optional. IndexedDB remains the first cache choice.
    }

    const device: "webgpu" | "wasm" =
      "gpu" in navigator && (navigator as Navigator & { gpu?: unknown }).gpu
        ? "webgpu"
        : "wasm";
    const options = {
      dtype: "q4" as const,
      device,
      progress_callback: (progress: BrowserAIProgress) => {
        const percent = typeof progress.progress === "number"
          ? Math.max(0, Math.min(100, Math.round(progress.progress)))
          : null;
        const file = progress.file ? " " + progress.file.split("/").pop() : "";
        onProgress({
          ...progress,
          status: percent === null
            ? "Loading local browser AI..." + file
            : "Loading local browser AI... " + percent + "%"
        });
      }
    };

    try {
      generator = await transformers.pipeline("text-generation", MODEL_ID, options);
    } catch (error) {
      if (device !== "webgpu") throw error;
      onProgress({ status: "Loading local browser AI with the compatibility engine...", progress: 0 });
      generator = await transformers.pipeline("text-generation", MODEL_ID, {
        ...options,
        device: "wasm"
      });
    }

    onProgress({ status: "Local browser AI is ready.", progress: 100 });
    return generator;
  })();

  generatorPromise = task;
  try {
    return await task;
  } catch (error) {
    generatorPromise = null;
    throw error;
  }
}

export async function generateBrowserLocalReply(
  messages: BrowserAIMessage[],
  onProgress: (progress: BrowserAIProgress) => void,
  onToken?: (token: string) => void
): Promise<string> {
  const model = await loadGenerator(onProgress);
  const transformers = await import("@huggingface/transformers") as unknown as TransformersModule;
  const streamer = new transformers.TextStreamer(model.tokenizer, {
    skip_prompt: true,
    skip_special_tokens: true,
    callback_function: (text: string) => onToken?.(text)
  });
  const results = await model(messages, {
    max_new_tokens: 700,
    temperature: 0.2,
    do_sample: false,
    return_full_text: false,
    streamer
  } as Parameters<TextGenerator>[1]);
  const generated = results[0]?.generated_text;
  let reply = "";

  if (typeof generated === "string") {
    reply = generated;
  } else if (Array.isArray(generated)) {
    const assistantMessages = generated.filter(item => item?.role === "assistant");
    const lastMessage = assistantMessages.at(-1);
    reply = typeof lastMessage?.content === "string" ? lastMessage.content : "";
  }

  reply = reply
    .replace(/^\s*(?:<\|im_start\|>assistant\s*)/i, "")
    .replace(/<\|im_end\|>|<\|endoftext\|>/g, "")
    .trim();

  if (!reply) throw new Error("The local model did not return a reply. Try again.");
  return reply;
}
