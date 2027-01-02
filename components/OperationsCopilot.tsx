"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { validateISO6346ContainerNumber } from "@/lib/compliance/iso6346";
import { runKyrqenAgentTools, type WorkspaceSnapshot } from "@/lib/kyrqen-agent-tools";
import { generateBrowserLocalAI, type BrowserAIChatMessage, type BrowserAIProgress } from "@/lib/browser-local-ai";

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
    air_waybill_number: string | null;
    incoterms: string | null;
    freight_payment_terms: string | null;
    origin_unlocode: string | null;
    destination_unlocode: string | null;
  };
  created_at?: string;
};

type CopilotShipment = {
  reference: string | null;
  bill_of_lading_number: string | null;
  air_waybill_number: string | null;
  container_numbers: string[];
  incoterms: string | null;
  freight_payment_terms: string | null;
  origin_unlocode: string | null;
  destination_unlocode: string | null;
  gross_weight: number | null;
  weight_unit: string | null;
  net_weight: number | null;
  net_weight_unit: string | null;
};

type CopilotDiscrepancy = {
  id: string;
  shipment_id: string | null;
  title: string;
  description: string;
  field_key: string;
  severity: string;
  rule_code: string;
  observed_values: unknown;
  source_document_ids: string[];
  status: string;
};

export type OperationsCopilotContext = {
  userEmail: string;
  workspaceName: string;
  shipmentCount: number;
  documentCount: number;
  pendingCount: number;
  discrepancyCount: number;
  documents: CopilotDocument[];
  shipments: CopilotShipment[];
  discrepancies: CopilotDiscrepancy[];
};

type Message = { id: string; role: "assistant" | "user"; content: string; badges?: string[]; source?: string; adminHint?: string };
const quickActions = [
  "Why is my uploaded file flagged right now?",
  "Check container MSKU9048215 and explain the math",
  "Write a short WhatsApp message to fix a 120 KG weight gap",
  "What is the difference between FOB and CIF on a Bill of Lading?"
];

const STARTER_DAILY_LIMIT = 15;
const GLOBAL_BETA_UNLIMITED = true;
type CopilotPlan = "starter" | "growth" | "pro";

function getPlanDailyLimit(plan: CopilotPlan): number {
  if (GLOBAL_BETA_UNLIMITED) return Number.POSITIVE_INFINITY;
  return plan === "starter" ? STARTER_DAILY_LIMIT : Number.POSITIVE_INFINITY;
}

function getDailyUsageKey(userEmail?: string): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  const account = encodeURIComponent((userEmail || "browser").trim().toLowerCase());
  return "kyrqen_ai_usage_" + year + "-" + month + "-" + day + "_" + account;
}


function label(value: string) {
  return value.replaceAll("_", " ");
}

function pendingDocuments(context: OperationsCopilotContext) {
  return context.documents.filter((document) => document.extraction_review_status === "pending");
}

function explainWorkspace(context: OperationsCopilotContext) {
  const pending = pendingDocuments(context);
  if (!context.documentCount) {
    return "Your " + context.workspaceName + " workspace is ready. No documents have been uploaded yet. Start with a Bill of Lading, commercial invoice or packing list; Kyrqen will extract a draft, flag evidence gaps and keep approval with an authorized operator.";
  }
  if (!pending.length) {
    return "Workspace snapshot: " + context.shipmentCount + " shipment(s), " + context.documentCount + " stored document(s), and no documents awaiting approval. There are " + context.discrepancyCount + " open discrepancy signal(s). Upload the next source file or open the approved archive.";
  }

  const examples = pending.slice(0, 3).map((document) => {
    const reasons = document.missing_fields.length
      ? document.missing_fields.map(label).join(", ")
      : document.processing_error || "operator review is still pending";
    return document.file_name + ": " + reasons + ".";
  });

  return "You have " + context.pendingCount + " document(s) awaiting human review. "
    + examples.join(" ")
    + (pending.length > 3 ? " And " + (pending.length - 3) + " more." : "")
    + " Open Needs Review to inspect the source evidence before approving anything.";
}

function createCorrectionEmail(language: string, context: OperationsCopilotContext) {
  const document = pendingDocuments(context)[0];
  const filename = document?.file_name ?? "the submitted shipping document";
  const reasons = document?.missing_fields.length
    ? document.missing_fields.map(label).join(", ")
    : document?.processing_error || "the source details need confirmation";
  const container = document?.extracted_data.container_numbers[0];
  const containerCheck = container ? validateISO6346ContainerNumber(container) : null;
  const issue = containerCheck?.formatValid && !containerCheck.valid
    ? "Container number " + container + " has a check-digit mismatch (calculated digit " + containerCheck.calculatedCheckDigit + "). "
    : "";
  const subject = language === "ms"
    ? "Permintaan dokumen penghantaran yang dibetulkan"
    : language === "zh"
      ? "请更正并重新提交运输文件"
      : language === "es"
        ? "Solicitud de corrección del documento de transporte"
        : "Request for corrected shipping document";
  const intro = language === "ms"
    ? "Salam sejahtera,\n\nKami sedang menyemak dokumen " + filename + ". Semakan awal menemui perkara yang memerlukan pengesahan: " + reasons + ". " + issue
    : language === "zh"
      ? "您好，\n\n我们正在审核文件 " + filename + "。初步检查发现以下信息需要确认：" + reasons + "。" + issue
      : language === "es"
        ? "Hola,\n\nEstamos revisando el documento " + filename + ". La revisión inicial detectó información que requiere confirmación: " + reasons + ". " + issue
        : "Hello,\n\nWe are reviewing " + filename + ". The initial document check identified details that need confirmation: " + reasons + ". " + issue;
  const request = language === "ms"
    ? "Sila semak dokumen sumber dan hantar versi yang dibetulkan dengan nombor rujukan penghantaran serta butiran kargo yang berkaitan. Jangan ubah maklumat berdasarkan tekaan."
    : language === "zh"
      ? "请核对原始资料，并重新提交已更正的文件，确保包含运输参考编号及相关货物信息。请勿根据猜测修改数据。"
      : language === "es"
        ? "Por favor, compruebe el documento original y envíe una versión corregida con la referencia del envío y los datos de carga pertinentes. No modifique información basándose en suposiciones."
        : "Please check the original source records and send a corrected version containing the shipment reference and relevant cargo details. Do not change information based on assumptions.";
  const closing = language === "ms"
    ? "\n\nTerima kasih,\nPasukan Operasi"
    : language === "zh"
      ? "\n\n谢谢，\n运营团队"
      : language === "es"
        ? "\n\nGracias,\nEquipo de Operaciones"
        : "\n\nThank you,\nOperations Team";
  return "Subject: " + subject + "\n\n" + intro + "\n\n" + request + closing;
}

function createCorrectionChat(language: string, context: OperationsCopilotContext) {
  const document = pendingDocuments(context)[0];
  const filename = document?.file_name ?? "the submitted shipping document";
  const reasons = document?.missing_fields.length
    ? document.missing_fields.map(label).join(", ")
    : document?.processing_error || "the source details need confirmation";
  const container = document?.extracted_data.container_numbers[0];
  const containerCheck = container ? validateISO6346ContainerNumber(container) : null;
  const containerNote = containerCheck?.formatValid && !containerCheck.valid
    ? " Container " + container + " has a check-digit mismatch; calculated digit " + containerCheck.calculatedCheckDigit + "."
    : "";
  if (language === "ms") {
    return "Salam, boleh semak dokumen " + filename + "?\n\n• Perkara untuk disahkan: " + reasons + "." + containerNote
      + "\n\nSila semak rekod asal dan kongsi dokumen yang dikemas kini jika perlu. Tiada pindaan dibuat.";
  }
  if (language === "zh") {
    return "您好，请协助核实文件 " + filename + "。\n\n• 需要确认：" + reasons + "。" + containerNote
      + "\n\n请核对原始记录，并在需要时提供更新后的文件。当前没有修改任何文件。";
  }
  if (language === "es") {
    return "Hola, ¿podrían revisar el documento " + filename + "?\n\n• Datos por confirmar: " + reasons + "." + containerNote
      + "\n\nComprueben los registros originales y envíen el documento actualizado si hace falta. No se ha modificado ningún archivo.";
  }
  return "Hello, could you please review " + filename + "?\n\n• Details to confirm: " + reasons + "." + containerNote
    + "\n\nPlease check the original records and share an updated source document if needed. No document has been changed.";
}


function renderInline(value: string): ReactNode[] {
  const parts = value.split(/(\*\*[^*]+\*\*|\x60[^\x60]+\x60|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g);
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("\x60") && part.endsWith("\x60")) return <code key={index}>{part.slice(1, -1)}</code>;
    if (part.startsWith("*") && part.endsWith("*")) return <em key={index}>{part.slice(1, -1)}</em>;
    const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+|mailto:[^)]+)\)$/);
    if (link) return <a key={index} href={link[2]} target="_blank" rel="noreferrer">{link[1]}</a>;
    return <span key={index}>{part}</span>;
  });
}

function renderMessage(content: string, onCopyCode: (value: string) => void): ReactNode[] {
  return content.split(/(\x60\x60\x60[\s\S]*?\x60\x60\x60)/g).map((block, blockIndex) => {
    if (block.startsWith("\x60\x60\x60")) {
      const match = block.match(/^\x60\x60\x60([^\n]*)\n?([\s\S]*?)\x60\x60\x60$/);
      const language = match?.[1].trim() || "Text";
      const codeText = (match?.[2] ?? block.replace(/\x60/g, "")).replace(/\n$/, "");
      return (
        <div className="copilot-code-card" key={blockIndex}>
          <div className="copilot-code-card-header">
            <span>{language}</span>
            <button type="button" onClick={() => onCopyCode(codeText)}>Copy code</button>
          </div>
          <pre><code>{codeText}</code></pre>
        </div>
      );
    }

    const lines = block.split("\n");
    const nodes: ReactNode[] = [];
    let lineIndex = 0;
    while (lineIndex < lines.length) {
      const line = lines[lineIndex];
      if (!line.trim()) {
        lineIndex += 1;
        continue;
      }
      const heading = line.match(/^(#{1,3})\s+(.+)$/);
      if (heading) {
        nodes.push(<h3 key={blockIndex + "-h-" + lineIndex}>{renderInline(heading[2])}</h3>);
        lineIndex += 1;
        continue;
      }
      if (/^>\s?/.test(line)) {
        const quoteLines: string[] = [];
        while (lineIndex < lines.length && /^>\s?/.test(lines[lineIndex])) {
          quoteLines.push(lines[lineIndex].replace(/^>\s?/, ""));
          lineIndex += 1;
        }
        nodes.push(<blockquote key={blockIndex + "-q-" + lineIndex}>{renderInline(quoteLines.join(" "))}</blockquote>);
        continue;
      }
      if (/^[-*•]\s+/.test(line)) {
        const items: string[] = [];
        while (lineIndex < lines.length && /^[-*•]\s+/.test(lines[lineIndex])) {
          items.push(lines[lineIndex].replace(/^[-*•]\s+/, ""));
          lineIndex += 1;
        }
        nodes.push(<ul key={blockIndex + "-ul-" + lineIndex}>{items.map((item, itemIndex) => <li key={itemIndex}>{renderInline(item)}</li>)}</ul>);
        continue;
      }
      if (/^\d+[.)]\s+/.test(line)) {
        const items: string[] = [];
        while (lineIndex < lines.length && /^\d+[.)]\s+/.test(lines[lineIndex])) {
          items.push(lines[lineIndex].replace(/^\d+[.)]\s+/, ""));
          lineIndex += 1;
        }
        nodes.push(<ol key={blockIndex + "-ol-" + lineIndex}>{items.map((item, itemIndex) => <li key={itemIndex}>{renderInline(item)}</li>)}</ol>);
        continue;
      }

      const paragraph: string[] = [];
      while (
        lineIndex < lines.length &&
        lines[lineIndex].trim() &&
        !/^(#{1,3})\s+/.test(lines[lineIndex]) &&
        !/^>\s?/.test(lines[lineIndex]) &&
        !/^[-*•]\s+/.test(lines[lineIndex]) &&
        !/^\d+[.)]\s+/.test(lines[lineIndex])
      ) {
        paragraph.push(lines[lineIndex]);
        lineIndex += 1;
      }
      nodes.push(<p key={blockIndex + "-p-" + lineIndex}>{renderInline(paragraph.join(" "))}</p>);
    }
    return <div className="copilot-markdown-block" key={blockIndex}>{nodes}</div>;
  });
}

export default function OperationsCopilot({
  open,
  onClose,
  context,
  contextError,
  localOnly = false
}: {
  open: boolean;
  onClose: () => void;
  context: OperationsCopilotContext | null;
  contextError: string;
  localOnly?: boolean;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [emailLanguage, setEmailLanguage] = useState("en");
  const [showEmail, setShowEmail] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [localModeEnabled, setLocalModeEnabled] = useState(localOnly);
  const [localProgress, setLocalProgress] = useState("");
  const [localProgressPercent, setLocalProgressPercent] = useState(0);
  const [dailyUsage, setDailyUsage] = useState(0);
  const [localError, setLocalError] = useState("");
  const [copied, setCopied] = useState("");
  const [sending, setSending] = useState(false);
  const [wideMode, setWideMode] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const messageSequence = useRef(0);
  const messagesRef = useRef<Message[]>([]);
  const requestAbortRef = useRef<AbortController | null>(null);
  const localStopRef = useRef(false);
  const visibleMessages: Message[] = messages.length > 0
    ? messages
    : context
      ? [{ id: "welcome", role: "assistant", content: explainWorkspace(context) }]
      : [];

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    if (open) scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [open, messages, showEmail, showChat, context]);

  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    try {
      const stored = Number(window.localStorage.getItem(getDailyUsageKey(context?.userEmail)) ?? "0");
      setDailyUsage(Number.isFinite(stored) && stored > 0 ? stored : 0);
    } catch {
      setDailyUsage(0);
    }
  }, [open, context?.userEmail]);

  const emailDraft = useMemo(
    () => context ? createCorrectionEmail(emailLanguage, context) : "",
    [context, emailLanguage]
  );
  const chatDraft = useMemo(
    () => context ? createCorrectionChat(emailLanguage, context) : "",
    [context, emailLanguage]
  );

  if (!open) return null;

  function makeLocalWorkspaceSnapshot(): WorkspaceSnapshot {
    if (!context) throw new Error("Workspace context is not loaded.");
    return {
      workspaceName: context.workspaceName,
      shipmentCount: context.shipmentCount,
      documentCount: context.documentCount,
      pendingCount: context.pendingCount,
      discrepancyCount: context.discrepancyCount,
      documents: context.documents.map(document => ({
        ...document,
        extracted_data: document.extracted_data as unknown as Record<string, unknown>
      })),
      shipments: context.shipments,
      discrepancies: context.discrepancies.map(item => ({ ...item, shipment_id: item.shipment_id ?? undefined }))
    };
  }

  async function answerWithLocalModel(
    prompt: string,
    assistantId: string,
    conversationHistory: Message[],
    serverContext?: { toolFacts?: unknown; workspaceSummary?: unknown; localSummary?: string; badges?: string[] }
  ) {
    const snapshot = makeLocalWorkspaceSnapshot();
    const toolPrompt = conversationHistory.filter((item) => item.role === "user").map((item) => item.content).join("\n");
    const checked = runKyrqenAgentTools(toolPrompt || prompt, snapshot, emailLanguage);
    const baseBadges = serverContext?.badges?.length ? serverContext.badges : checked.badges;
    const localBadges = localOnly
      ? baseBadges.map((badge) => badge.replace("workspace file(s)", "sample file(s)"))
      : baseBadges;
    const safeWorkspace = {
      workspaceName: context?.workspaceName ?? "Workspace",
      shipmentCount: context?.shipmentCount ?? 0,
      documentCount: context?.documentCount ?? 0,
      pendingCount: context?.pendingCount ?? 0,
      discrepancyCount: context?.discrepancyCount ?? 0,
      documents: context?.documents.slice(0, 12) ?? [],
      shipments: context?.shipments.slice(0, 20) ?? [],
      discrepancies: context?.discrepancies.slice(0, 20) ?? []
    };
    const verifiedToolFacts = serverContext?.toolFacts ?? checked.verifiedFacts;
    const verifiedWorkspace = serverContext?.workspaceSummary ?? safeWorkspace;
    const localSystemPrompt = [
      "You are Kyrqen Helper, a freight document assistant.",
      ...(localOnly ? ["This is an example workspace, not a real customer shipment."] : []),
      "Use plain everyday words. Do not use business buzzwords or long dash punctuation.",
      "Answer the user's question directly. Remember the conversation history.",
      "Use VERIFIED_TOOL_FACTS as the source of truth for container numbers, check digits, AWB checks, weight math, and rule results.",
      "Use only WORKSPACE_CONTEXT for file names, shipment references, statuses, and workspace counts.",
      "Never guess a missing number, rule, document field, or shipment fact. Say when the records do not contain it.",
      "Do not claim a document was changed, a message was sent, or a shipment was approved.",
      "Format the answer with short paragraphs, bold key points, and simple bullet lists when helpful.",
      "",
      "VERIFIED_TOOL_FACTS:",
      JSON.stringify(verifiedToolFacts),
      "",
      "WORKSPACE_CONTEXT:",
      JSON.stringify(verifiedWorkspace)
    ].join("\n");
    const history: BrowserAIChatMessage[] = conversationHistory
      .filter((item) => item.content.trim())
      .slice(-20)
      .map((item) => ({ role: item.role, content: item.content }));
    const modelMessages: BrowserAIChatMessage[] = [
      { role: "system", content: localSystemPrompt },
      ...history
    ];

    setMessages((current) => current.map((item) => item.id === assistantId
      ? { ...item, badges: [...new Set([...localBadges, "Local browser model selected"])] }
      : item
    ));
    setLocalError("");
    setLocalProgress("Loading local browser AI...");
    setLocalProgressPercent(1);

    let tokenCount = 0;
    try {
      const finalText = await generateBrowserLocalAI({
        messages: modelMessages,
        onProgress: (progress: BrowserAIProgress) => {
          setLocalProgress(progress.message);
          setLocalProgressPercent(progress.percent);
        },
        onToken: (token: string) => {
          if (localStopRef.current || !token) return;
          tokenCount += token.length;
          setMessages((current) => current.map((item) => item.id === assistantId
            ? { ...item, content: item.content + token }
            : item
          ));
        }
      });

      if (localStopRef.current) {
        setMessages((current) => current.map((item) => item.id === assistantId
          ? { ...item, source: "Stopped" }
          : item
        ));
        return;
      }

      if (!tokenCount && finalText.trim()) {
        for (let index = 0; index < finalText.length; index += 28) {
          const part = finalText.slice(index, index + 28);
          tokenCount += part.length;
          setMessages((current) => current.map((item) => item.id === assistantId
            ? { ...item, content: item.content + part }
            : item
          ));
          await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
          if (localStopRef.current) break;
        }
      }
      if (!tokenCount) throw new Error("The local model returned no text. Try again or use verified checks only.");

      setMessages((current) => current.map((item) => item.id === assistantId
        ? { ...item, source: "Local browser model" }
        : item
      ));
      setLocalProgress("Local browser AI is ready.");
      setLocalProgressPercent(100);
    } catch (error) {
      const detail = error instanceof Error ? error.message : "The local model could not start.";
      setLocalError(detail);
      setMessages((current) => current.map((item) => item.id === assistantId
        ? {
            ...item,
            content: (serverContext?.localSummary || checked.localSummary) + "\n\nThe local model could not load, so this reply shows verified checks only.",
            badges: localBadges,
            source: "verified-local-tools"
          }
        : item
      ));
    }
  }

  function recordDailyQuestion(): boolean {
    const limit = getPlanDailyLimit("starter");
    let current = dailyUsage;
    try {
      const key = getDailyUsageKey(context?.userEmail);
      const stored = Number(window.localStorage.getItem(key) ?? "0");
      current = Number.isFinite(stored) && stored > 0 ? stored : dailyUsage;
      if (current >= limit) return false;
      const next = current + 1;
      window.localStorage.setItem(key, String(next));
      setDailyUsage(next);
      return true;
    } catch {
      if (current >= limit) return false;
      setDailyUsage(current + 1);
      return true;
    }
  }

  async function submitPrompt(value: string, historyOverride?: Message[]) {
    const prompt = value.trim();
    if (!prompt || !context || sending) return;

    if (!recordDailyQuestion()) {
      setMessages((current) => [...current, {
        id: "limit-" + (messageSequence.current + 1),
        role: "assistant",
        content: "You have reached today's Starter plan limit. Try again tomorrow."
      }]);
      return;
    }

    const baseHistory = historyOverride ?? messages;
    const conversationHistory: Message[] = [...baseHistory, { id: "pending-user", role: "user" as const, content: prompt }].slice(-20);
    const sequence = messageSequence.current + 1;
    messageSequence.current = sequence;
    const userMessage: Message = { id: "user-" + sequence, role: "user", content: prompt };
    const assistantId = "assistant-" + sequence;
    const assistantMessage: Message = { id: assistantId, role: "assistant", content: "", badges: [] };
    const lower = prompt.toLowerCase();
    const wantsChat = lower.includes("whatsapp") || lower.includes("wechat");
    const wantsEmail = !wantsChat && (lower.includes("draft") || lower.includes("supplier") || lower.includes("email"));
    setMessages((current) => [...current, userMessage, assistantMessage]);
    if (wantsEmail) setShowEmail(true);
    if (wantsChat) setShowChat(true);
    setInput("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    localStopRef.current = false;
    setSending(true);

    try {
      if (localModeEnabled) {
        await answerWithLocalModel(prompt, assistantId, conversationHistory);
        return;
      }

      const abortController = new AbortController();
      requestAbortRef.current = abortController;
      const response = await fetch("/api/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        credentials: "same-origin",
        signal: abortController.signal,
        body: JSON.stringify({
          messages: conversationHistory.map((item) => ({ role: item.role, content: item.content })),
          language: emailLanguage
        })
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(typeof payload.error === "string" ? payload.error : "The helper request failed.");
      }

      const payload = await response.json() as {
        fallbackToBrowserAI?: boolean;
        toolFacts?: unknown;
        workspaceSummary?: unknown;
        localSummary?: string;
        badges?: string[];
      };
      if (payload.fallbackToBrowserAI !== true) {
        throw new Error("The server did not return verified local checks.");
      }

      setLocalModeEnabled(true);
      await answerWithLocalModel(prompt, assistantId, conversationHistory, {
        toolFacts: payload.toolFacts,
        workspaceSummary: payload.workspaceSummary,
        localSummary: payload.localSummary,
        badges: payload.badges
      });
    } catch (error) {
      const stopped = localStopRef.current || (error instanceof DOMException && error.name === "AbortError");
      if (stopped) {
        setMessages((current) => current.map((item) => item.id === assistantId
          ? { ...item, source: "Stopped", content: item.content || "Generation stopped." }
          : item
        ));
      } else {
        const detail = error instanceof Error ? error.message : "Please try again.";
        setMessages((current) => current.map((item) => item.id === assistantId
          ? { ...item, content: "I could not complete the verified checks. " + detail }
          : item
        ));
      }
    } finally {
      requestAbortRef.current = null;
      setSending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submitPrompt(input);
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submitPrompt(input);
    }
  }

  function handleInputChange(event: ChangeEvent<HTMLTextAreaElement>) {
    const nextValue = event.currentTarget.value;
    setInput(nextValue);
    const element = event.currentTarget;
    element.style.height = "auto";
    element.style.height = Math.min(element.scrollHeight, 112) + "px";
  }

  function stopGeneration() {
    localStopRef.current = true;
    requestAbortRef.current?.abort();
  }

  function regenerateLast() {
    if (sending) return;
    const current = messagesRef.current;
    let assistantIndex = -1;
    for (let index = current.length - 1; index >= 0; index -= 1) {
      if (current[index].role === "assistant" && current[index].id !== "welcome") {
        assistantIndex = index;
        break;
      }
    }
    if (assistantIndex < 0) return;
    let userIndex = assistantIndex - 1;
    while (userIndex >= 0 && current[userIndex].role !== "user") userIndex -= 1;
    if (userIndex < 0) return;
    const prompt = current[userIndex].content;
    const historyBeforePrompt = current.slice(0, userIndex);
    setMessages(historyBeforePrompt);
    setShowEmail(false);
    setShowChat(false);
    void submitPrompt(prompt, historyBeforePrompt);
  }

  async function copyText(id: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(id);
      window.setTimeout(() => setCopied(""), 1600);
    } catch {
      setCopied("copy-error");
    }
  }

  return (
    <div className="copilot-overlay" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <aside className={"copilot-drawer" + (wideMode ? " copilot-drawer-wide" : "")} role="dialog" aria-modal="true" aria-labelledby="copilot-title">
        <header className="copilot-header">
          <div><span className="copilot-spark">✦</span><div><h2 id="copilot-title">Kyrqen Helper</h2><p>{context ? context.workspaceName + " · Live workspace records" : "Workspace assistant"}</p></div></div>
          <div className="copilot-header-status"><span className="copilot-beta-pill">Global Beta · Unlimited Free</span><span className="copilot-engine-pill">{localModeEnabled ? "Local Browser AI ✓" : "Verified Checks ✓"}</span><small>{dailyUsage} questions today</small></div>
          <div className="copilot-header-actions"><button type="button" onClick={() => setWideMode(value => !value)} aria-pressed={wideMode}>{wideMode ? "Narrow" : "Expand"}</button><button type="button" onClick={() => setShowSettings(value => !value)} aria-expanded={showSettings}>Settings</button><button type="button" onClick={() => { setMessages([]); setShowEmail(false); setShowChat(false); setCopied(""); }} disabled={!messages.length}>Clear chat</button><button type="button" className="copilot-close" onClick={onClose} aria-label="Close Kyrqen Helper">×</button></div>
        </header>
        {showSettings ? (
          <section className="copilot-settings-popover" aria-label="Kyrqen Helper settings">
            <strong>Copilot settings</strong>
            {localOnly ? (
              <p className="copilot-sample-local-note">The public sample always uses the model in this browser. Prompts are not sent to a cloud AI provider.</p>
            ) : (
              <>
                <label className="copilot-local-toggle">
                  <input
                    type="checkbox"
                    checked={localModeEnabled}
                    onChange={(event) => {
                      setLocalError("");
                      setLocalModeEnabled(event.target.checked);
                    }}
                  />
                  <span>Local Browser AI Mode (Zero Cloud)</span>
                </label>
                <p>When this is on, your question and workspace summary are processed in this browser. The model downloads once and is saved in browser storage. Your signed-in workspace still loads through Kyrqen.</p>
              </>
            )}
            {localProgress ? <div className="copilot-local-progress" role="status"><small>{localProgress}</small><progress max={100} value={localProgressPercent} aria-label="Local model download progress" /></div> : null}
            {localError ? <small className="copilot-local-error" role="alert">{localError}</small> : null}
          </section>
        ) : null}
        {context ? (
          <div className="copilot-snapshot">
            <span className="copilot-connected">● Connected to Workspace ({context.workspaceName} · {context.documentCount} files)</span>
            <span><strong>{context.pendingCount}</strong> pending</span>
            <span><strong>{context.documentCount}</strong> documents</span>
            <span><strong>{context.discrepancyCount}</strong> open signals</span>
          </div>
        ) : <div className="copilot-loading" role="status">{contextError || "Loading workspace snapshot…"}</div>}
        <div className="copilot-messages" ref={scrollRef} aria-live="polite">
          {visibleMessages.map((message) => {
            const isLastAssistant = message.role === "assistant" && message.id === [...messages].reverse().find(item => item.role === "assistant")?.id;
            const whatsappText = message.content
              .replace(/\*\*(.*?)\*\*/g, "$1")
              .replace(/\x60([^\x60]+)\x60/g, "$1")
              .replace(/^[-*]\s+/gm, "• ");
            return (
              <article className={"copilot-message copilot-message-" + message.role} key={message.id}>
                <span className="copilot-message-label">{message.role === "assistant" ? "KYRQEN" : "YOU"}</span>
                {message.badges?.length ? <div className="copilot-tool-badges">{message.badges.map((badge, index) => <span key={badge + index}>✓ {badge}</span>)}</div> : null}
                <div className="copilot-message-body copilot-markdown">
                  {message.content
                    ? renderMessage(message.content, value => copyText(message.id + "-code", value))
                    : (sending && message.role === "assistant" ? <span className="copilot-generating">Thinking through your question...</span> : null)}
                </div>
                {message.adminHint ? <div className="copilot-admin-hint copilot-admin-hint-inline">{message.adminHint}</div> : null}
                {message.role === "assistant" && message.content ? (
                  <div className="copilot-message-actions">
                    <button type="button" onClick={() => copyText(message.id, message.content)}><span aria-hidden="true">▢</span> {copied === message.id ? "Copied" : "Copy"}</button>
                    <button type="button" onClick={() => copyText(message.id + "-chat", whatsappText)}><span aria-hidden="true">↗</span> {copied === message.id + "-chat" ? "Copied" : "Copy for WhatsApp"}</button>
                    {isLastAssistant && !sending ? <button type="button" onClick={regenerateLast}><span aria-hidden="true">↻</span> Regenerate</button> : null}
                    <small>{message.source ? (message.source === "verified-local-tools" ? "Verified local checks only" : message.source === "Stopped" ? "Generation stopped" : message.source === "Local browser model" ? "Answered locally on this device" : "Answered by " + message.source) : "Reply in progress"}</small>
                  </div>
                ) : null}
                {isLastAssistant && sending ? <button type="button" className="copilot-stop-button" onClick={stopGeneration}>Stop generating</button> : null}
              </article>
            );
          })}
          {showEmail && context ? (
            <section className="copilot-email-card">
              <div className="copilot-email-heading"><strong>Supplier correction email</strong><span>Draft only · not sent</span></div>
              <label htmlFor="copilot-email-language">Language</label>
              <select id="copilot-email-language" value={emailLanguage} onChange={(event) => setEmailLanguage(event.target.value)}>
                <option value="en">English</option>
                <option value="ms">Bahasa Melayu</option>
                <option value="zh">Mandarin Chinese</option>
                <option value="es">Spanish</option>
              </select>
              <pre>{emailDraft}</pre>
              <button type="button" className="copilot-copy-email" onClick={() => copyText("email", emailDraft)}>{copied === "email" ? "Copied to clipboard ✓" : "Copy email draft"}</button>
            </section>
          ) : null}
          {showChat && context ? (
            <section className="copilot-email-card">
              <div className="copilot-email-heading"><strong>WhatsApp / WeChat correction</strong><span>Draft only · not sent</span></div>
              <label htmlFor="copilot-chat-language">Language</label>
              <select id="copilot-chat-language" value={emailLanguage} onChange={(event) => setEmailLanguage(event.target.value)}>
                <option value="en">English</option>
                <option value="ms">Bahasa Melayu</option>
                <option value="zh">Mandarin Chinese</option>
                <option value="es">Spanish</option>
              </select>
              <pre>{chatDraft}</pre>
              <button type="button" className="copilot-copy-email" onClick={() => copyText("chat", chatDraft)}>{copied === "chat" ? "Copied to clipboard ✓" : "Copy chat message"}</button>
            </section>
          ) : null}
        </div>
        <div className="copilot-quick-actions">
          {quickActions.map((action) => <button type="button" key={action} disabled={sending} onClick={() => {
            const lowerAction = action.toLowerCase();
            if (lowerAction.includes("whatsapp") || lowerAction.includes("wechat")) {
              setShowChat(true);
              submitPrompt(action);
            } else if (lowerAction.includes("draft")) {
              setShowEmail(true);
              submitPrompt(action);
            } else {
              submitPrompt(action);
            }
          }}>{action}</button>)}
        </div>
        <form className="copilot-input-row copilot-composer" onSubmit={handleSubmit}>
          <textarea
            ref={textareaRef}
            rows={Math.min(4, Math.max(1, input.split("\n").length))}
            value={input}
            onChange={handleInputChange}
            onKeyDown={handleInputKeyDown}
            placeholder="Message Kyrqen Helper..."
            aria-label="Message Kyrqen Helper"
            disabled={!context || sending}
          />
          <button className="copilot-send-button" type="submit" aria-label="Send message" title="Send message" disabled={!context || !input.trim() || sending}>↑</button>
        </form>
        <p className="copilot-disclaimer">{localModeEnabled ? (localOnly ? "Public sample mode uses a model in this browser. The sample workspace stays in this page. The first model download is saved in browser storage." : "Local AI mode is on. The model processes your prompt and workspace snapshot in this browser. Kyrqen still loads signed-in workspace records through its server. Model files are saved in browser storage.") : "Local AI mode is off. Kyrqen sends your prompt to its server for sign-in and verified freight checks only. No cloud AI model is used. Always review the source document before approval."}</p>
      </aside>
    </div>
  );
}
