"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { validateISO6346ContainerNumber } from "@/lib/compliance/iso6346";
import { runKyrqenAgentTools, type WorkspaceSnapshot } from "@/lib/kyrqen-agent-tools";
import { generateBrowserLocalReply, type BrowserAIMessage, type BrowserAIProgress } from "@/lib/browser-local-ai";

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
type BrowserFallback = {
  toolFacts?: Record<string, unknown>;
  workspaceSummary?: WorkspaceSnapshot;
  badges?: string[];
  localSummary?: string;
};

const STARTER_DAILY_LIMIT = 15;
const GLOBAL_BETA_UNLIMITED = true;
const LANGUAGE_OPTIONS = [
  { value: "en", label: "English" },
  { value: "ms", label: "Bahasa Melayu" },
  { value: "zh", label: "中文 · Mandarin" },
  { value: "es", label: "Español" }
] as const;

function localDayKey() {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
}

function usageStorageKey(userEmail?: string) {
  return "kyrqen-copilot-usage-" + encodeURIComponent((userEmail || "browser").trim().toLowerCase());
}

type CopilotPlan = "starter" | "growth" | "pro";

function dailyLimitForPlan(plan: CopilotPlan) {
  if (GLOBAL_BETA_UNLIMITED) return Number.POSITIVE_INFINITY;
  return plan === "starter" ? STARTER_DAILY_LIMIT : Number.POSITIVE_INFINITY;
}


function emptyWorkspaceSnapshot(): WorkspaceSnapshot {
  return {
    workspaceName: "Workspace context is off",
    shipmentCount: 0,
    documentCount: 0,
    pendingCount: 0,
    discrepancyCount: 0,
    documents: [],
    shipments: [],
    discrepancies: []
  };
}

const quickActions = [
  "Why is my uploaded file flagged right now?",
  "Check container MSKU9048215 and explain the math",
  "Write a short WhatsApp message to fix a 120 KG weight gap",
  "What is the difference between FOB and CIF on a Bill of Lading?"
];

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
  const [includeWorkspaceContext, setIncludeWorkspaceContext] = useState(true);
  const [settingsReady, setSettingsReady] = useState(false);
  const [todayUsage, setTodayUsage] = useState(0);
  const [showEmail, setShowEmail] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [localModeEnabled, setLocalModeEnabled] = useState(localOnly);
  const [localProgress, setLocalProgress] = useState("");
  const [localProgressPercent, setLocalProgressPercent] = useState(0);
  const [localError, setLocalError] = useState("");
  const [copied, setCopied] = useState("");
  const [sending, setSending] = useState(false);
  const [wideMode, setWideMode] = useState(false);
  const [providerAdminHint, setProviderAdminHint] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const messageSequence = useRef(0);
  const messagesRef = useRef<Message[]>([]);
  const requestAbortRef = useRef<AbortController | null>(null);
  const localStopRef = useRef(false);
  const visibleMessages: Message[] = messages.length > 0
    ? messages
    : context
      ? [{
          id: "welcome",
          role: "assistant",
          content: includeWorkspaceContext
            ? explainWorkspace(context)
            : "Workspace context is off. Ask a question or enter a freight reference to run a check."
        }]
      : [];

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    try {
      const savedLanguage = window.localStorage.getItem("kyrqen-copilot-language");
      if (LANGUAGE_OPTIONS.some(option => option.value === savedLanguage)) {
        setEmailLanguage(savedLanguage ?? "en");
      }
      const savedWorkspace = window.localStorage.getItem("kyrqen-copilot-include-workspace");
      if (savedWorkspace !== null) setIncludeWorkspaceContext(savedWorkspace === "true");
    } catch {
      // Settings stay usable when browser storage is blocked.
    } finally {
      setSettingsReady(true);
    }
  }, []);

  useEffect(() => {
    if (!settingsReady) return;
    try {
      window.localStorage.setItem("kyrqen-copilot-language", emailLanguage);
      window.localStorage.setItem("kyrqen-copilot-include-workspace", String(includeWorkspaceContext));
    } catch {
      // The current setting still works for this open session.
    }
  }, [emailLanguage, includeWorkspaceContext, settingsReady]);

  useEffect(() => {
    if (open) scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [open, messages, showEmail, showChat, context]);

  useEffect(() => {
    if (!settingsReady) return;
    try {
      const savedUsage = window.localStorage.getItem(usageStorageKey(context?.userEmail));
      if (savedUsage) {
        const parsed = JSON.parse(savedUsage) as { day?: string; count?: number };
        setTodayUsage(parsed.day === localDayKey() && typeof parsed.count === "number" ? Math.max(0, parsed.count) : 0);
      } else {
        setTodayUsage(0);
      }
    } catch {
      setTodayUsage(0);
    }
  }, [settingsReady, context?.userEmail]);

  const draftContext = useMemo(() => {
    if (!context) return null;
    if (includeWorkspaceContext) return context;
    return {
      ...context,
      workspaceName: "Workspace context is off",
      shipmentCount: 0,
      documentCount: 0,
      pendingCount: 0,
      discrepancyCount: 0,
      documents: [],
      shipments: [],
      discrepancies: []
    };
  }, [context, includeWorkspaceContext]);
  const emailDraft = useMemo(
    () => draftContext ? createCorrectionEmail(emailLanguage, draftContext) : "",
    [draftContext, emailLanguage]
  );
  const chatDraft = useMemo(
    () => draftContext ? createCorrectionChat(emailLanguage, draftContext) : "",
    [draftContext, emailLanguage]
  );
  const latestAssistantSource = [...messages].reverse().find(message => message.role === "assistant" && message.source)?.source;
  const engineStatus = localModeEnabled || localOnly || latestAssistantSource === "Local browser model"
    ? "Local Browser AI ✓"
    : "Local fallback ready";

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
    fallback?: BrowserFallback
  ) {
    const snapshot = includeWorkspaceContext
      ? (fallback?.workspaceSummary ?? makeLocalWorkspaceSnapshot())
      : emptyWorkspaceSnapshot();
    const toolPrompt = conversationHistory
      .filter(item => item.role === "user")
      .map(item => item.content)
      .join("\n");
    const checked = runKyrqenAgentTools(toolPrompt || prompt, snapshot, emailLanguage);
    const verifiedFacts = fallback?.toolFacts ?? checked.verifiedFacts;
    const badges = [...new Set([...(fallback?.badges ?? checked.badges), "Local browser AI"])];
    const localBadges = localOnly
      ? badges.map(badge => badge.replace("workspace file(s)", "sample file(s)"))
      : badges;

    setMessages(current => current.map(item => item.id === assistantId
      ? { ...item, badges: localBadges }
      : item
    ));

    const safeWorkspace = includeWorkspaceContext ? {
      workspaceName: snapshot.workspaceName,
      shipmentCount: snapshot.shipmentCount,
      documentCount: snapshot.documentCount,
      pendingCount: snapshot.pendingCount,
      discrepancyCount: snapshot.discrepancyCount,
      documents: snapshot.documents.slice(0, 12),
      shipments: snapshot.shipments.slice(0, 20),
      discrepancies: snapshot.discrepancies.slice(0, 20)
    } : emptyWorkspaceSnapshot();

    const languageName = emailLanguage === "zh"
      ? "Mandarin Chinese"
      : LANGUAGE_OPTIONS.find(option => option.value === emailLanguage)?.label ?? "English";
    const localSystemPrompt = [
      "You are Kyrqen Helper, a freight and trade assistant built into Kyrqen.",
      ...(localOnly ? ["This is an illustrative public sample packet, not a real customer shipment."] : []),
      "Reply in " + languageName + " for every answer and correction draft. Keep shipment IDs, container codes, AWB numbers, amounts and dates exactly as supplied.",
      "Answer clearly in simple everyday words, including questions that are not about freight.",
      "Remember the conversation history and handle follow-up requests such as translation, shortening and reformatting without losing earlier facts.",
      "Use short paragraphs and simple lists where useful. Do not use corporate buzzwords or long dash punctuation.",
      "Use VERIFIED_TOOL_FACTS as the only source for ISO 6346 container checks, IATA Air Waybill Mod-7 checks, weight calculations, Incoterms and freight rules. Do not guess or recalculate a verified result.",
      "Use only WORKSPACE_CONTEXT for workspace files, shipment records and flags. The workspace context is off when its summary says so. Say when a detail is missing.",
      "Do not claim a document was changed, a message was sent or a shipment was approved.",
      "Keep the answer useful for an operations worker.",
      "",
      "VERIFIED_TOOL_FACTS:",
      JSON.stringify(verifiedFacts),
      "",
      "FREIGHT_TOOL_SUMMARY:",
      fallback?.localSummary ?? checked.localSummary,
      "",
      "WORKSPACE_CONTEXT:",
      JSON.stringify(safeWorkspace)
    ].join("\n");

    const history: BrowserAIMessage[] = conversationHistory
      .filter(item => item.content.trim())
      .slice(-20)
      .map(item => ({ role: item.role, content: item.content }));

    setLocalProgress("Loading local browser AI...");
    setLocalProgressPercent(0);
    const reply = await generateBrowserLocalReply([
      { role: "system", content: localSystemPrompt },
      ...history
    ], (progress: BrowserAIProgress) => {
      if (progress.status) setLocalProgress(progress.status);
      if (typeof progress.progress === "number") {
        const percent = Math.max(0, Math.min(100, Math.round(progress.progress)));
        setLocalProgressPercent(percent);
        if (!progress.status) setLocalProgress("Loading local browser AI... " + percent + "%");
      }
    }, (token: string) => {
      if (localStopRef.current || !token) return;
      setMessages(current => current.map(item => item.id === assistantId
        ? { ...item, content: item.content + token }
        : item
      ));
    });

    if (localStopRef.current) {
      setMessages(current => current.map(item => item.id === assistantId
        ? { ...item, source: "Stopped" }
        : item
      ));
      return;
    }

    setMessages(current => current.map(item => item.id === assistantId
      ? { ...item, content: reply, source: "Local browser model" }
      : item
    ));
    setLocalProgress("Local browser AI is ready.");
  }

  async function submitPrompt(value: string, historyOverride?: Message[]) {
    const prompt = value.trim();
    if (!prompt || !context || sending) return;

    if (todayUsage >= dailyLimitForPlan("starter")) {
      setMessages(current => [...current, {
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
    setMessages(current => [...current, userMessage, assistantMessage]);
    if (wantsEmail) setShowEmail(true);
    if (wantsChat) setShowChat(true);
    setInput("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    setProviderAdminHint("");
    localStopRef.current = false;
    setSending(true);
    setTodayUsage(current => {
      const next = current + 1;
      try {
        window.localStorage.setItem(usageStorageKey(context.userEmail), JSON.stringify({ day: localDayKey(), count: next }));
      } catch {
        // The count still works for this open session when storage is blocked.
      }
      return next;
    });
    try {
      if (localModeEnabled) {
        await answerWithLocalModel(prompt, assistantId, conversationHistory);
        return;
      }

      const history = conversationHistory.map(item => ({ role: item.role, content: item.content }));
      const abortController = new AbortController();
      requestAbortRef.current = abortController;
      const response = await fetch("/api/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        credentials: "same-origin",
        signal: abortController.signal,
        body: JSON.stringify({
          messages: history,
          language: emailLanguage,
          includeWorkspaceContext
        })
      });
      const payload = await response.json().catch(() => ({})) as {
        error?: string;
        fallbackToBrowserAI?: boolean;
        toolFacts?: Record<string, unknown>;
        workspaceSummary?: WorkspaceSnapshot;
        badges?: string[];
        localSummary?: string;
        content?: string;
        source?: string;
      };
      if (!response.ok) {
        throw new Error(typeof payload.error === "string" ? payload.error : "The helper request failed.");
      }
      if (payload.fallbackToBrowserAI) {
        setLocalModeEnabled(true);
        setMessages(current => current.map(item => item.id === assistantId
          ? { ...item, badges: [...(payload.badges ?? []), "Switching to browser-local AI"] }
          : item
        ));
        await answerWithLocalModel(prompt, assistantId, conversationHistory, payload);
        return;
      }
      if (typeof payload.content !== "string" || !payload.content.trim()) {
        await answerWithLocalModel(prompt, assistantId, conversationHistory);
        return;
      }
      setMessages(current => current.map(item => item.id === assistantId
        ? { ...item, content: payload.content ?? "", badges: payload.badges ?? [], source: payload.source ?? "Configured server" }
        : item
      ));
    } catch (error) {
      const stopped = localStopRef.current || (error instanceof DOMException && error.name === "AbortError");
      if (stopped) {
        setMessages(current => current.map(item => item.id === assistantId
          ? { ...item, source: "Stopped", content: item.content || "Generation stopped." }
          : item
        ));
      } else {
        const detail = error instanceof Error ? error.message : "Please try again.";
        setLocalError(detail);
        setMessages(current => current.map(item => item.id === assistantId ? {
          ...item,
          content: localModeEnabled
            ? "Local mode could not complete this reply. Nothing was sent to a cloud AI provider. " + detail
            : "I could not complete this request. " + detail
        } : item));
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
          <div><span className="copilot-spark">✦</span><div><h2 id="copilot-title">Kyrqen Helper</h2><p>{context ? context.workspaceName + " · Live workspace records" : "Workspace assistant"}</p></div><span className="copilot-beta-pill" title={todayUsage + " requests today. Starter limit: " + STARTER_DAILY_LIMIT + (GLOBAL_BETA_UNLIMITED ? ". Beta access is unlimited." : ".")}>Global Beta · Unlimited Free</span><span className="copilot-engine-pill">{engineStatus}</span></div>
          <div className="copilot-header-actions"><button type="button" onClick={() => setWideMode(value => !value)} aria-pressed={wideMode}>{wideMode ? "Narrow" : "Expand"}</button><button type="button" onClick={() => setShowSettings(value => !value)} aria-expanded={showSettings}>Settings</button><button type="button" onClick={() => { setMessages([]); setShowEmail(false); setShowChat(false); setCopied(""); setProviderAdminHint(""); }} disabled={!messages.length}>Clear chat</button><button type="button" className="copilot-close" onClick={onClose} aria-label="Close Kyrqen Helper">×</button></div>
        </header>
        {showSettings ? (
          <section className="copilot-settings-popover" aria-label="Kyrqen Helper settings">
            <strong>Copilot settings</strong>
            {localOnly ? (
              <p className="copilot-sample-local-note">The public sample always uses the model in this browser. Prompts stay on this device.</p>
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
                <p>When this is on, your question and the selected workspace summary stay in this browser. The first use downloads the model files to this device.</p>
              </>
            )}
            <label className="copilot-settings-field">
              <span>Response language</span>
              <select value={emailLanguage} onChange={(event) => setEmailLanguage(event.target.value)}>
                {LANGUAGE_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <label className="copilot-local-toggle copilot-workspace-toggle">
              <input
                type="checkbox"
                checked={includeWorkspaceContext}
                onChange={(event) => setIncludeWorkspaceContext(event.target.checked)}
              />
              <span>Include live workspace files &amp; flags</span>
            </label>
            <p>Turn this off to answer without using workspace files, shipment records or flags. Checks you type in your question still run.</p>
            {localProgress ? <div className="copilot-local-progress" role="status"><small>{localProgress}</small><progress max={100} value={localProgressPercent} aria-label="Local model download progress" /></div> : null}
            {localError ? <small className="copilot-local-error" role="alert">{localError}</small> : null}
          </section>
        ) : null}
        {context ? (
          includeWorkspaceContext ? (
            <div className="copilot-snapshot">
              <span className="copilot-connected">● Connected to Workspace ({context.workspaceName} · {context.documentCount} files)</span>
              <span><strong>{context.pendingCount}</strong> pending</span>
              <span><strong>{context.documentCount}</strong> documents</span>
              <span><strong>{context.discrepancyCount}</strong> open signals</span>
            </div>
          ) : (
            <div className="copilot-snapshot"><span>Workspace files &amp; flags are off for Copilot</span></div>
          )
        ) : <div className="copilot-loading" role="status">{contextError || "Loading workspace snapshot…"}</div>}
        {localProgress && sending ? <div className="copilot-local-progress" role="status">{localProgress}</div> : null}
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
              <small>Draft language follows your Copilot setting.</small>
              <pre>{emailDraft}</pre>
              <button type="button" className="copilot-copy-email" onClick={() => copyText("email", emailDraft)}>{copied === "email" ? "Copied to clipboard ✓" : "Copy email draft"}</button>
            </section>
          ) : null}
          {showChat && context ? (
            <section className="copilot-email-card">
              <div className="copilot-email-heading"><strong>WhatsApp / WeChat correction</strong><span>Draft only · not sent</span></div>
              <small>Draft language follows your Copilot setting.</small>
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
        <p className="copilot-disclaimer">{localModeEnabled || localOnly ? "Local mode is on. Your question and selected workspace summary are processed by the model in this browser. First use downloads model files. Full PDFs and private file links are not sent." : "With Local Browser AI Mode off, Kyrqen checks access and freight facts on its server, then sends the checked facts to the local model in this browser. Full PDFs and private file links are not sent. Always check the source file before approval."}</p>
      </aside>
    </div>
  );
}
