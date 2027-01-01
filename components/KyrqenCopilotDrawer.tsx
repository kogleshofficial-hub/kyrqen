"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { runKyrqenAgentTools, type ToolBadge } from "@/lib/kyrqen-agent-tools";

type CopilotDocument = {
  id: string;
  shipment_id: string | null;
  file_name: string;
  document_type: string;
  processing_status: string;
  extraction_review_status: string;
  missing_fields: string[];
  processing_error: string | null;
  extracted_data: {
    shipment_reference: string | null;
    bill_of_lading_number: string | null;
    container_numbers: string[];
    gross_weight: number | null;
    weight_unit: string | null;
    net_weight: number | null;
    net_weight_unit: string | null;
    [key: string]: unknown;
  };
  created_at: string;
};

export type OperationsCopilotContext = {
  userEmail: string;
  workspaceName: string;
  shipmentCount: number;
  documentCount: number;
  pendingCount: number;
  discrepancyCount: number;
  documents: CopilotDocument[];
};

type Message = {
  id: string;
  role: "assistant" | "user";
  content: string;
  badges?: ToolBadge[];
  provider?: string;
  error?: boolean;
};

type WebLLMEngine = {
  chat: {
    completions: {
      create: (args: {
        messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
        stream: true;
        temperature?: number;
        max_tokens?: number;
      }) => Promise<AsyncIterable<{ choices?: Array<{ delta?: { content?: string } }> }>>;
    };
  };
};

declare global {
  interface Window {
    kyrqenWebLLM?: {
      CreateMLCEngine: (
        modelId: string,
        options?: { initProgressCallback?: (progress: { text?: string; progress?: number }) => void }
      ) => Promise<WebLLMEngine>;
    };
  }
}

const starters = [
  "Why is my uploaded file flagged right now?",
  "Check container MSKU9048215 and explain the math",
  "Write a short WhatsApp message to fix a 120 KG weight gap",
  "What is the difference between FOB and CIF on a Bill of Lading?"
];

function renderInline(text: string) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`") && part.endsWith("`")) return <code key={index} className="rounded bg-slate-100 px-1 py-0.5 text-[0.92em]">{part.slice(1, -1)}</code>;
    return <span key={index}>{part}</span>;
  });
}

function MessageText({ content }: { content: string }) {
  const lines = content.split("\n");
  return <div className="space-y-2 text-sm leading-6">
    {lines.map((line, index) => {
      const trimmed = line.trim();
      if (!trimmed) return <div key={index} className="h-1" />;
      if (/^#{1,3}\s/.test(trimmed)) return <h3 key={index} className="font-bold text-slate-900">{renderInline(trimmed.replace(/^#{1,3}\s/, ""))}</h3>;
      if (/^[-*•]\s/.test(trimmed)) return <div key={index} className="flex gap-2 pl-1"><span aria-hidden="true">•</span><span>{renderInline(trimmed.replace(/^[-*•]\s/, ""))}</span></div>;
      return <p key={index}>{renderInline(line)}</p>;
    })}
  </div>;
}

function makeSystemPrompt(facts: unknown, workspaceName: string) {
  return [
    "You are Kyrqen Helper, a practical freight document assistant.",
    "Answer the exact question in simple, everyday English. Never use corporate buzzwords, em dashes or en dashes.",
    "Use VERIFIED_TOOL_FACTS for all check digits, weight math, document comparisons and freight term checks. Do not guess or redo these values.",
    "Use the real files and flags in WORKSPACE_CONTEXT. Never invent filenames, references, shipment numbers or document details.",
    "Draft clear supplier messages when asked. Do not claim a message was sent.",
    "Say when a fact is missing. Keep the answer short and useful.",
    "VERIFIED_TOOL_FACTS: " + JSON.stringify(facts),
    "WORKSPACE_CONTEXT: " + JSON.stringify({ workspaceName })
  ].join("\n");
}

async function loadWebLLMModule(): Promise<NonNullable<Window["kyrqenWebLLM"]>> {
  if (window.kyrqenWebLLM) return window.kyrqenWebLLM;
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-kyrqen-web-llm="1"]');
    const script = existing ?? document.createElement("script");
    const finish = () => {
      if (window.kyrqenWebLLM) resolve(window.kyrqenWebLLM);
      else reject(new Error("The browser model could not be loaded. Check your connection and try again."));
    };
    if (existing) {
      script.addEventListener("load", finish, { once: true });
      script.addEventListener("error", () => reject(new Error("The browser model could not be loaded.")), { once: true });
      return;
    }
    script.type = "module";
    script.src = "/web-llm-loader.js";
    script.dataset.kyrqenWebLlm = "1";
    script.onload = finish;
    script.onerror = () => reject(new Error("The browser model could not be loaded."));
    document.head.appendChild(script);
  });
}

export default function KyrqenCopilotDrawer({
  open,
  onClose,
  context,
  contextError
}: {
  open: boolean;
  onClose: () => void;
  context: OperationsCopilotContext | null;
  contextError: string;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [usageCount, setUsageCount] = useState(0);
  const [usageDate, setUsageDate] = useState("");
  const [localMode, setLocalMode] = useState(false);
  const [localBusy, setLocalBusy] = useState(false);
  const [localStatus, setLocalStatus] = useState("");
  const [localEngine, setLocalEngine] = useState<WebLLMEngine | null>(null);
  const [copied, setCopied] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const messageSequence = useRef(0);

  useEffect(() => {
    if (!open) return;
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" });
    const savedDate = window.localStorage.getItem("kyrqen-helper-date");
    const savedCount = Number(window.localStorage.getItem("kyrqen-helper-count") || "0");
    if (savedDate !== today) {
      window.localStorage.setItem("kyrqen-helper-date", today);
      window.localStorage.setItem("kyrqen-helper-count", "0");
      setUsageCount(0);
    } else setUsageCount(Number.isFinite(savedCount) ? Math.max(0, savedCount) : 0);
    setUsageDate(today);
  }, [open]);

  useEffect(() => {
    if (open) scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [open, messages, localStatus]);

  useEffect(() => () => abortRef.current?.abort(), []);

  async function enableLocalMode() {
    if (localEngine) {
      setLocalMode(true);
      return;
    }
    if (!(navigator as Navigator & { gpu?: unknown }).gpu) {
      setLocalStatus("This browser does not support WebGPU. Use cloud mode instead.");
      setLocalMode(false);
      return;
    }
    setLocalBusy(true);
    setLocalStatus("Loading the local model. The first download can be large.");
    try {
      const webllm = await loadWebLLMModule();
      const engine = await webllm.CreateMLCEngine("Llama-3.2-1B-Instruct-q4f16_1-MLC", {
        initProgressCallback: (progress) => {
          const percent = typeof progress.progress === "number" ? Math.round(progress.progress * 100) : null;
          setLocalStatus(percent === null ? (progress.text || "Loading local model...") : "Loading local model: " + percent + "%");
        }
      });
      setLocalEngine(engine);
      setLocalMode(true);
      setLocalStatus("Local model ready. New prompts stay on this device.");
    } catch (error) {
      setLocalMode(false);
      setLocalStatus(error instanceof Error ? error.message : "The local model could not start.");
    } finally {
      setLocalBusy(false);
    }
  }

  function resetUsage() {
    window.localStorage.setItem("kyrqen-helper-count", "0");
    window.localStorage.setItem("kyrqen-helper-date", usageDate || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" }));
    setUsageCount(0);
  }

  async function copyReply(id: string, text: string, asChat = false) {
    const value = asChat
      ? text.replace(/^#{1,3}\s*/gm, "").replace(/\*\*(.*?)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1").replace(/\n{3,}/g, "\n\n").trim()
      : text;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(id + (asChat ? "-chat" : "-reply"));
      window.setTimeout(() => setCopied(""), 1500);
    } catch {
      setCopied("copy-error");
    }
  }

  async function streamCloud(history: Array<{ role: "user" | "assistant"; content: string }>, assistantId: string) {
    const controller = new AbortController();
    abortRef.current = controller;
    const response = await fetch("/api/copilot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
      body: JSON.stringify({ messages: history.slice(-20) })
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({})) as { error?: string; toolBadges?: ToolBadge[] };
      setMessages((current) => current.map((message) => message.id === assistantId
        ? { ...message, content: payload.error || "The text service could not answer this question.", badges: payload.toolBadges ?? [], error: true }
        : message));
      return;
    }
    if (!response.body) throw new Error("The text service did not return a stream.");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let answer = "";
    const processBlock = (block: string) => {
      const lines = block.split("\n");
      const event = lines.find((line) => line.startsWith("event:"))?.slice(6).trim() || "message";
      const data = lines.filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("\n");
      if (!data) return;
      if (event === "meta") {
        try {
          const meta = JSON.parse(data) as { provider?: string; toolBadges?: ToolBadge[] };
          setMessages((current) => current.map((message) => message.id === assistantId
            ? { ...message, provider: meta.provider, badges: meta.toolBadges ?? [] }
            : message));
        } catch { /* Ignore malformed stream metadata. */ }
        return;
      }
      if (event === "error") {
        try {
          const payload = JSON.parse(data) as { message?: string };
          throw new Error(payload.message || "The stream ended early.");
        } catch (error) {
          if (error instanceof Error && error.message !== "Unexpected end of JSON input") throw error;
        }
      }
      if (data === "[DONE]") return;
      try {
        const chunk = JSON.parse(data) as { choices?: Array<{ delta?: { content?: string } }> };
        const token = chunk.choices?.[0]?.delta?.content;
        if (typeof token === "string" && token) {
          answer += token;
          setMessages((current) => current.map((message) => message.id === assistantId ? { ...message, content: answer } : message));
        }
      } catch {
        // Provider keep-alive lines are ignored.
      }
    };
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      let splitAt = buffer.indexOf("\n\n");
      while (splitAt >= 0) {
        const block = buffer.slice(0, splitAt);
        buffer = buffer.slice(splitAt + 2);
        processBlock(block);
        splitAt = buffer.indexOf("\n\n");
      }
      if (done) break;
    }
    if (!answer.trim()) {
      setMessages((current) => current.map((message) => message.id === assistantId
        ? { ...message, content: "The model returned no text. Please try again.", error: true }
        : message));
    }
  }

  async function runLocal(history: Array<{ role: "user" | "assistant"; content: string }>, assistantId: string, question: string) {
    if (!context || !localEngine) throw new Error("The local model is not ready.");
    const tools = runKyrqenAgentTools(question, {
      workspaceName: context.workspaceName,
      shipmentCount: context.shipmentCount,
      documentCount: context.documentCount,
      pendingCount: context.pendingCount,
      discrepancyCount: context.discrepancyCount,
      documents: context.documents
    });
    setMessages((current) => current.map((message) => message.id === assistantId
      ? { ...message, badges: tools.badges, provider: "On this device" }
      : message));
    const stream = await localEngine.chat.completions.create({
      messages: [
        { role: "system", content: makeSystemPrompt(tools.facts, context.workspaceName) },
        ...history
      ],
      stream: true,
      temperature: 0.2,
      max_tokens: 850
    });
    let answer = "";
    for await (const chunk of stream) {
      const token = chunk.choices?.[0]?.delta?.content;
      if (typeof token === "string" && token) {
        answer += token;
        setMessages((current) => current.map((message) => message.id === assistantId ? { ...message, content: answer } : message));
      }
    }
    if (!answer.trim()) throw new Error("The local model returned no text. Try cloud mode.");
  }

  async function submitPrompt(value: string) {
    const prompt = value.trim();
    if (!prompt || !context || busy || localBusy) return;
    if (!localMode && usageCount >= 15) return;
    const sequence = ++messageSequence.current;
    const userMessage: Message = { id: "user-" + sequence, role: "user", content: prompt };
    const assistantId = "assistant-" + sequence;
    const assistantMessage: Message = { id: assistantId, role: "assistant", content: "" };
    const history = [...messages, userMessage].map((message) => ({ role: message.role, content: message.content }));
    setMessages((current) => [...current, userMessage, assistantMessage]);
    setInput("");
    setBusy(true);
    if (!localMode) {
      const nextCount = usageCount + 1;
      setUsageCount(nextCount);
      window.localStorage.setItem("kyrqen-helper-date", usageDate || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" }));
      window.localStorage.setItem("kyrqen-helper-count", String(nextCount));
    }
    try {
      if (localMode) await runLocal(history, assistantId, prompt);
      else await streamCloud(history, assistantId);
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      setMessages((current) => current.map((message) => message.id === assistantId
        ? { ...message, content: error instanceof Error ? error.message : "The helper could not answer this question.", error: true }
        : message));
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitPrompt(input);
  }

  function clearChat() {
    abortRef.current?.abort();
    setMessages([]);
    setInput("");
    messageSequence.current = 0;
  }

  function closeDrawer() {
    abortRef.current?.abort();
    onClose();
  }

  if (!open) return null;

  return (
    <div className="copilot-overlay" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) closeDrawer();
    }}>
      <aside className="copilot-drawer" role="dialog" aria-modal="true" aria-labelledby="copilot-title">
        <header className="copilot-header">
          <div>
            <span className="copilot-spark" aria-hidden="true">✦</span>
            <div>
              <h2 id="copilot-title">Kyrqen Helper</h2>
              <p>{context ? context.workspaceName + " · Freight checks and workspace files" : "Workspace assistant"}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" className="copilot-close" onClick={clearChat} aria-label="Clear chat" title="Clear chat">↻</button>
            <button type="button" className="copilot-close" onClick={closeDrawer} aria-label="Close Kyrqen Helper">×</button>
          </div>
        </header>

        {context ? (
          <div className="copilot-snapshot">
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-800">
              <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-emerald-500" />Connected to Workspace ({context.workspaceName} · {context.documentCount} files)
            </span>
            <span><strong>{context.pendingCount}</strong> pending</span>
            <span><strong>{context.discrepancyCount}</strong> open flags</span>
          </div>
        ) : <div className="copilot-loading" role="status">{contextError || "Loading workspace..."}</div>}

        <div className="copilot-messages" ref={scrollRef} aria-live="polite">
          {!messages.length ? (
            <div className="copilot-welcome">
              <strong>What do you need to check?</strong>
              <p>Ask about a file, freight number, weight, payment term or supplier message.</p>
            </div>
          ) : null}
          {messages.map((message) => (
            <article className={"copilot-message copilot-message-" + message.role} key={message.id}>
              <span className="copilot-message-label">{message.role === "assistant" ? "KYRQEN HELPER" : "YOU"}</span>
              {message.content ? <MessageText content={message.content} /> : <p className="text-sm text-slate-500">Checking your question...</p>}
              {message.role === "assistant" ? (
                <>
                  {message.provider ? <p className="mt-2 text-[11px] text-slate-500">Answered by {message.provider}</p> : null}
                  {message.badges?.length ? <div className="mt-2 flex flex-wrap gap-1.5">{message.badges.map((badge) => <span key={badge.id} className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-800">{badge.label} ✓</span>)}</div> : null}
                  {message.content && !message.error ? <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" className="button button-quiet" onClick={() => void copyReply(message.id, message.content)}>{copied === message.id + "-reply" ? "Copied ✓" : "Copy reply"}</button>
                    <button type="button" className="button button-quiet" onClick={() => void copyReply(message.id, message.content, true)}>{copied === message.id + "-chat" ? "Copied ✓" : "Copy as WhatsApp / WeChat note"}</button>
                  </div> : null}
                </>
              ) : null}
            </article>
          ))}
        </div>

        <div className="copilot-quick-actions">
          {starters.map((starter) => <button type="button" key={starter} disabled={!context || busy || localBusy || (!localMode && usageCount >= 15)} onClick={() => void submitPrompt(starter)}>{starter}</button>)}
        </div>

        <div className="mx-4 mb-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className="flex items-center justify-between gap-3">
            <div><strong className="text-xs text-slate-800">AI settings</strong><p className="mt-0.5 text-[11px] text-slate-500">Cloud answers use your configured free-tier provider. Local answers run on this device.</p></div>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input type="checkbox" checked={localMode} disabled={localBusy} onChange={(event) => {
                if (event.target.checked) void enableLocalMode();
                else setLocalMode(false);
              }} />
              Local WebGPU
            </label>
          </div>
          {localStatus ? <p className="mt-2 text-[11px] text-slate-600" role="status">{localStatus}</p> : null}
          {localMode ? <p className="mt-2 text-[11px] text-emerald-700">After the first model download, your chat prompts stay on this device.</p> : null}
        </div>

        <form className="copilot-input-row" onSubmit={handleSubmit}>
          <input value={input} onChange={(event) => setInput(event.target.value)} placeholder="Ask a question about your shipment..." aria-label="Ask Kyrqen Helper" disabled={!context || busy || localBusy || (!localMode && usageCount >= 15)} />
          <button type="submit" disabled={!context || !input.trim() || busy || localBusy || (!localMode && usageCount >= 15)}>{busy ? "Working..." : localMode ? "Ask locally" : "Send"}</button>
        </form>
        {!localMode ? (
          <div className="flex items-center justify-between gap-3 px-4 pb-3 text-[11px] text-slate-500">
            <span>Free Plan: {Math.max(0, 15 - usageCount)} of 15 cloud questions left today</span>
            {usageCount >= 15 ? <button type="button" className="underline" onClick={resetUsage}>Reset Beta Demo Limit</button> : null}
          </div>
        ) : <p className="px-4 pb-3 text-[11px] text-slate-500">Local mode has no daily cloud question limit.</p>}
        <p className="copilot-disclaimer">AI replies are drafts, not shipment approvals. Check every result against the source file.</p>
      </aside>
    </div>
  );
}
