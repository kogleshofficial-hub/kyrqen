"use client";

export type BrowserAIChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type BrowserAIProgress = {
  message: string;
  percent: number;
};

type ProgressInfo = {
  status?: string;
  file?: string;
  progress?: number;
  progress_total?: number;
};

type IndexedDbEntry = {
  url: string;
  body: ArrayBuffer;
  status: number;
  statusText: string;
  headers: Array<[string, string]>;
};

type IndexedDbCacheLike = {
  match(url: string): Promise<Response | undefined>;
  put(url: string, response: Response): Promise<void>;
};

type TextGenerationPipeline = {
  tokenizer: unknown;
  (
    messages: BrowserAIChatMessage[],
    options: {
      max_new_tokens: number;
      do_sample: boolean;
      streamer: unknown;
    }
  ): Promise<Array<{ generated_text?: string | Array<{ role?: string; content?: string }> }>>;
};

type TransformersModule = {
  pipeline: (
    task: "text-generation",
    model: string,
    options: {
      dtype: "q4";
      device?: "webgpu";
      progress_callback: (info: ProgressInfo) => void;
    }
  ) => Promise<TextGenerationPipeline>;
  TextStreamer: new (
    tokenizer: unknown,
    options: {
      skip_prompt: boolean;
      skip_special_tokens: boolean;
      callback_function: (text: string) => void;
    }
  ) => unknown;
  env?: {
    useBrowserCache?: boolean;
    useCustomCache?: boolean;
    useFSCache?: boolean;
    customCache?: IndexedDbCacheLike;
  };
};

const MODEL_ID = "onnx-community/Qwen2.5-0.5B-Instruct";
const MODULE_URL = "https://esm.run/@huggingface/transformers@4.4.0";
let pipelinePromise: Promise<TextGenerationPipeline> | null = null;
let libraryPromise: Promise<TransformersModule> | null = null;

function openCacheDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("kyrqen-browser-ai-cache", 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains("model-files")) {
        database.createObjectStore("model-files", { keyPath: "url" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("The browser model cache could not open."));
    request.onblocked = () => reject(new Error("The browser model cache is busy in another tab."));
  });
}

class IndexedDbModelCache implements IndexedDbCacheLike {
  async match(url: string): Promise<Response | undefined> {
    let database: IDBDatabase | null = null;
    try {
      database = await openCacheDatabase();
      const entry = await new Promise<IndexedDbEntry | undefined>((resolve, reject) => {
        const transaction = database!.transaction("model-files", "readonly");
        const request = transaction.objectStore("model-files").get(url);
        request.onsuccess = () => resolve(request.result as IndexedDbEntry | undefined);
        request.onerror = () => reject(request.error ?? new Error("The model cache read failed."));
        transaction.onabort = () => reject(transaction.error ?? new Error("The model cache read was stopped."));
      });
      if (!entry) return undefined;
      return new Response(entry.body, {
        status: entry.status,
        statusText: entry.statusText,
        headers: entry.headers
      });
    } catch {
      return undefined;
    } finally {
      database?.close();
    }
  }

  async put(url: string, response: Response): Promise<void> {
    let database: IDBDatabase | null = null;
    try {
      const clone = response.clone();
      const entry: IndexedDbEntry = {
        url,
        body: await clone.arrayBuffer(),
        status: clone.status,
        statusText: clone.statusText,
        headers: Array.from(clone.headers.entries())
      };
      database = await openCacheDatabase();
      await new Promise<void>((resolve, reject) => {
        const transaction = database!.transaction("model-files", "readwrite");
        transaction.objectStore("model-files").put(entry);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error ?? new Error("The model cache write failed."));
        transaction.onabort = () => reject(transaction.error ?? new Error("The model cache write was stopped."));
      });
    } catch {
      // Cache failures must not stop a model download or response.
    } finally {
      database?.close();
    }
  }
}

async function loadLibrary(): Promise<TransformersModule> {
  if (!libraryPromise) {
    libraryPromise = import(/* webpackIgnore: true */ MODULE_URL)
      .then((module) => module as unknown as TransformersModule)
      .catch((error) => {
        libraryPromise = null;
        throw error;
      });
  }
  return libraryPromise;
}

async function loadPipeline(onProgress: (progress: BrowserAIProgress) => void): Promise<TextGenerationPipeline> {
  if (typeof window === "undefined") {
    throw new Error("Browser AI can only run in a browser.");
  }
  if (!window.isSecureContext) {
    throw new Error("Browser AI needs a secure HTTPS page.");
  }
  if (!("indexedDB" in window)) {
    throw new Error("This browser does not support the local model cache.");
  }

  onProgress({ message: "Loading local browser AI library...", percent: 2 });
  const library = await loadLibrary();
  if (typeof library.pipeline !== "function" || typeof library.TextStreamer !== "function") {
    throw new Error("The local model library did not load correctly.");
  }

  if (library.env) {
    library.env.useBrowserCache = false;
    library.env.useCustomCache = true;
    library.env.useFSCache = false;
    library.env.customCache = new IndexedDbModelCache();
  }

  const progressCallback = (info: ProgressInfo) => {
    if (info.status === "ready") {
      onProgress({ message: "Local browser AI is ready.", percent: 100 });
      return;
    }
    const rawPercent = typeof info.progress_total === "number"
      ? info.progress_total
      : typeof info.progress === "number"
        ? info.progress
        : 0;
    const percent = Math.max(3, Math.min(99, Math.round(rawPercent)));
    const file = typeof info.file === "string" && info.file ? " " + info.file : "";
    const message = rawPercent > 0
      ? "Loading local browser AI... " + percent + "%"
      : "Loading local browser AI..." + file;
    onProgress({ message, percent });
  };

  const hasWebGpu = Boolean((navigator as Navigator & { gpu?: unknown }).gpu);
  if (hasWebGpu) {
    try {
      onProgress({ message: "Preparing local browser AI for your graphics processor...", percent: 4 });
      return await library.pipeline("text-generation", MODEL_ID, {
        dtype: "q4",
        device: "webgpu",
        progress_callback: progressCallback
      });
    } catch {
      onProgress({ message: "Switching to the browser's standard processor...", percent: 4 });
    }
  }

  return library.pipeline("text-generation", MODEL_ID, {
    dtype: "q4",
    progress_callback: progressCallback
  });
}

async function getPipeline(onProgress: (progress: BrowserAIProgress) => void): Promise<TextGenerationPipeline> {
  if (!pipelinePromise) {
    pipelinePromise = loadPipeline(onProgress).catch((error) => {
      pipelinePromise = null;
      throw error;
    });
  } else {
    onProgress({ message: "Opening the saved local model...", percent: 94 });
  }
  return pipelinePromise;
}

function getAssistantText(result: Array<{ generated_text?: string | Array<{ role?: string; content?: string }> }>): string {
  const generated = result[0]?.generated_text;
  if (typeof generated === "string") return generated;
  if (Array.isArray(generated)) {
    const assistant = [...generated].reverse().find((message) => message.role === "assistant");
    return assistant?.content ?? "";
  }
  return "";
}

export async function generateBrowserLocalAI(input: {
  messages: BrowserAIChatMessage[];
  onToken: (token: string) => void;
  onProgress: (progress: BrowserAIProgress) => void;
}): Promise<string> {
  const generator = await getPipeline(input.onProgress);
  const library = await loadLibrary();
  const streamer = new library.TextStreamer(generator.tokenizer, {
    skip_prompt: true,
    skip_special_tokens: true,
    callback_function: input.onToken
  });
  const result = await generator(input.messages, {
    max_new_tokens: 420,
    do_sample: false,
    streamer
  });
  input.onProgress({ message: "Local browser AI is ready.", percent: 100 });
  return getAssistantText(result);
}
