"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { validateISO6346ContainerNumber } from "@/lib/compliance/iso6346";
import { validateIataAirWaybillNumber } from "@/lib/compliance/tradeValidator";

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

type Message = { id: string; role: "assistant" | "user"; content: string; badges?: string[]; source?: string };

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

function toKilograms(value: number, unit: string) {
  const normalized = unit.toLowerCase();
  if (normalized === "lb" || normalized === "lbs") return value * 0.45359237;
  if (normalized === "mt" || normalized === "t" || normalized === "tonne" || normalized === "tonnes") return value * 1000;
  return value;
}

function formatWeight(kg: number) {
  return kg.toLocaleString("en-US", { maximumFractionDigits: 3 }) + " kg · "
    + (kg * 2.20462262185).toLocaleString("en-US", { maximumFractionDigits: 2 }) + " lb · "
    + (kg / 1000).toLocaleString("en-US", { maximumFractionDigits: 4 }) + " mt";
}

function workspaceFlagSummary(context: OperationsCopilotContext) {
  const flagged = pendingDocuments(context);
  if (!flagged.length) return "No pending document is currently flagged in the latest workspace snapshot.";
  return flagged.slice(0, 5).map((document) => {
    const reasons = [...document.missing_fields.map(label)];
    if (document.processing_error) reasons.push(document.processing_error);
    for (const number of document.extracted_data.container_numbers) {
      const check = validateISO6346ContainerNumber(number);
      if (check.formatValid && !check.valid) {
        reasons.push(number + " has a check-digit mismatch; calculated digit " + check.calculatedCheckDigit + ".");
      }
    }
    const gross = document.extracted_data.gross_weight;
    const net = document.extracted_data.net_weight;
    if (typeof gross === "number" && typeof net === "number") {
      const grossKg = toKilograms(gross, document.extracted_data.weight_unit || "kg");
      const netKg = toKilograms(net, document.extracted_data.net_weight_unit || "kg");
      if (netKg > grossKg) reasons.push("net weight exceeds gross weight after unit conversion");
    }
    return document.file_name + ": " + (reasons.length ? reasons.join("; ") : "pending operator review") + ".";
  }).join("\n");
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


function renderInline(value: string) {
  return value.split(/(\*\*[^*]+\*\*|\x60[^\x60]+\x60)/g).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("\x60") && part.endsWith("\x60")) return <code key={index}>{part.slice(1, -1)}</code>;
    return <span key={index}>{part}</span>;
  });
}
function renderMessage(content: string) {
  return content.split(/(\x60\x60\x60[\s\S]*?\x60\x60\x60)/g).map((block, index) => {
    if (block.startsWith("\x60\x60\x60")) return <pre key={index}><code>{block.replace(/^\x60\x60\x60[^\n]*\n?/, "").replace(/\x60\x60\x60$/, "")}</code></pre>;
    return <div key={index}>{block.split("\n").map((line, lineIndex) => line.startsWith("- ") || line.startsWith("• ")
      ? <div key={lineIndex} className="copilot-markdown-list">• {renderInline(line.slice(2))}</div>
      : <p key={lineIndex}>{renderInline(line)}</p>)}</div>;
  });
}

export default function OperationsCopilot({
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
  const [emailLanguage, setEmailLanguage] = useState("en");
  const [showEmail, setShowEmail] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [copied, setCopied] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const messageSequence = useRef(0);
  const visibleMessages: Message[] = messages.length > 0
    ? messages
    : context
      ? [{ id: "welcome", role: "assistant", content: explainWorkspace(context) }]
      : [];

  useEffect(() => {
    if (open) scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [open, messages, showEmail, showChat, context]);

  const emailDraft = useMemo(
    () => context ? createCorrectionEmail(emailLanguage, context) : "",
    [context, emailLanguage]
  );
  const chatDraft = useMemo(
    () => context ? createCorrectionChat(emailLanguage, context) : "",
    [context, emailLanguage]
  );

  if (!open) return null;

  async function submitPrompt(value: string) {
    const prompt = value.trim();
    if (!prompt || !context || sending) return;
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
    setSending(true);
    try {
      const history = [...messages, userMessage].slice(-20).map(item => ({ role: item.role, content: item.content }));
      const response = await fetch("/api/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        credentials: "same-origin",
        body: JSON.stringify({ messages: history, language: emailLanguage })
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(typeof payload.error === "string" ? payload.error : "The helper request failed.");
      }
      if (!response.body) throw new Error("The browser did not receive a reply stream.");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          try {
            const payload = JSON.parse(line.slice(5).trim()) as { type?: string; token?: string; badges?: string[]; source?: string; name?: string };
            if (payload.type === "meta" && Array.isArray(payload.badges)) {
              setMessages(current => current.map(item => item.id === assistantId ? { ...item, badges: payload.badges } : item));
            } else if (payload.type === "token" && typeof payload.token === "string") {
              setMessages(current => current.map(item => item.id === assistantId ? { ...item, content: item.content + payload.token } : item));
            } else if (payload.type === "provider" && payload.name) {
              setMessages(current => current.map(item => item.id === assistantId ? { ...item, badges: [...(item.badges ?? []), payload.name + " unavailable, trying next service"] } : item));
            } else if (payload.type === "done" && payload.source) {
              setMessages(current => current.map(item => item.id === assistantId ? { ...item, source: payload.source } : item));
            }
          } catch { /* Ignore incomplete or unrelated stream lines. */ }
        }
      }
    } catch (error) {
      setMessages(current => current.map(item => item.id === assistantId ? { ...item, content: "I could not complete this request. " + (error instanceof Error ? error.message : "Please try again.") } : item));
    } finally {
      setSending(false);
    }
  }
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submitPrompt(input);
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
      <aside className="copilot-drawer" role="dialog" aria-modal="true" aria-labelledby="copilot-title">
        <header className="copilot-header">
          <div><span className="copilot-spark">✦</span><div><h2 id="copilot-title">Kyrqen Helper</h2><p>{context ? context.workspaceName + " · Live workspace records" : "Workspace assistant"}</p></div></div>
          <div className="copilot-header-actions"><button type="button" onClick={() => { setMessages([]); setShowEmail(false); setShowChat(false); setCopied(""); }} disabled={!messages.length}>Clear chat</button><button type="button" className="copilot-close" onClick={onClose} aria-label="Close Kyrqen Helper">×</button></div>
        </header>
        {context ? (
          <div className="copilot-snapshot">
            <span className="copilot-connected">● Connected to Workspace ({context.workspaceName} · {context.documentCount} files)</span>
            <span><strong>{context.pendingCount}</strong> pending</span>
            <span><strong>{context.documentCount}</strong> documents</span>
            <span><strong>{context.discrepancyCount}</strong> open signals</span>
          </div>
        ) : <div className="copilot-loading" role="status">{contextError || "Loading workspace snapshot…"}</div>}
        <div className="copilot-messages" ref={scrollRef} aria-live="polite">
          {visibleMessages.map((message) => (
            <article className={"copilot-message copilot-message-" + message.role} key={message.id}>
              <span className="copilot-message-label">{message.role === "assistant" ? "KYRQEN" : "YOU"}</span>
              {message.badges?.length ? <div className="copilot-tool-badges">{message.badges.map((badge, index) => <span key={badge + index}>✓ {badge}</span>)}</div> : null}
              <div className={/[A-Z]{3}[UJZ][0-9]{7}/i.test(message.content) ? "copilot-message-output copilot-markdown" : "copilot-markdown"}>{message.content ? renderMessage(message.content) : (sending && message.role === "assistant" ? "Checking your workspace..." : "")}</div>
              {message.role === "assistant" && message.content ? <div className="copilot-message-actions"><button type="button" onClick={() => copyText(message.id, message.content)}>{copied === message.id ? "Copied ✓" : copied === "copy-error" ? "Copy unavailable" : "Copy reply"}</button><button type="button" onClick={() => copyText(message.id + "-chat", message.content.replace(/\n{3,}/g, "\n\n"))}>{copied === message.id + "-chat" ? "Copied ✓" : "Copy as WhatsApp / WeChat note"}</button><small>{message.source ? (message.source === "verified-local-tools" ? "Verified local checks only" : "Answered by " + message.source) : "Reply in progress"}</small></div> : null}
            </article>
          ))}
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
        <form className="copilot-input-row" onSubmit={handleSubmit}>
          <input value={input} onChange={(event) => setInput(event.target.value)} placeholder="Ask about your files, shipment or freight rules..." aria-label="Ask Kyrqen Helper" disabled={!context || sending} />
          <button type="submit" disabled={!context || !input.trim() || sending}>{sending ? "Checking..." : "Send"}</button>
        </form>
        <p className="copilot-disclaimer">AI replies use workspace records and exact checks shown above. Always check the source file before approval.</p>
      </aside>
    </div>
  );
}
