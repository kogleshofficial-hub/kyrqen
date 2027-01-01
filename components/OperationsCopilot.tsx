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

type Message = { id: string; role: "assistant" | "user"; content: string };

const quickActions = [
  "Why is my uploaded file flagged?",
  "Check container MSKU9048215",
  "Write a WhatsApp fix message for my supplier",
  "Explain FOB vs CIF in simple words"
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

function respondTo(prompt: string, context: OperationsCopilotContext) {
  const awbNumbers = prompt.match(/\b[0-9]{3}-?[0-9]{8}\b/g) ?? [];
  if (awbNumbers.length && /\b(?:AWB|AIR\s*WAYBILL|MASTER)\b/i.test(prompt)) {
    return awbNumbers.map((number) => {
      const check = validateIataAirWaybillNumber(number);
      if (!check.formatValid) return number + ": format needs review. " + (check.error ?? "");
      return number + ": " + (check.valid ? "Master AWB Mod-7 check digit matches" : "Master AWB Mod-7 check-digit mismatch")
        + ". Airline prefix: " + check.airlinePrefix
        + "; supplied digit: " + check.suppliedCheckDigit
        + "; expected digit: " + check.expectedCheckDigit + ". "
        + "This checks the number format and Mod-7 digit only. It does not confirm airline allocation or shipment existence.";
    }).join("\n\n");
  }

  const containerNumbers = prompt.toUpperCase().match(/\b[A-Z]{3}[UJZ][0-9]{7}\b/g) ?? [];
  if (containerNumbers.length) {
    return containerNumbers.map((number) => {
      const check = validateISO6346ContainerNumber(number);
      if (!check.formatValid) return number + ": format needs review. " + (check.error ?? "");
      return number + ": " + (check.valid ? "check digit matches" : "check-digit mismatch")
        + ". Supplied digit: " + check.suppliedCheckDigit
        + "; calculated digit: " + check.calculatedCheckDigit + ". "
        + "This verifies the identifier format and check digit only; it does not confirm registration or physical container identity.";
    }).join("\n\n");
  }

  const conversionMatch = prompt.match(/\b([\d,.]+)\s*(kg|kgs|lb|lbs|mt|t|tonnes?)\s*(?:to|in)\s*(kg|kgs|lb|lbs|mt|t|tonnes?)\b/i);
  if (conversionMatch) {
    const sourceValue = Number(conversionMatch[1].replace(/,/g, ""));
    const sourceUnit = conversionMatch[2];
    const targetUnit = conversionMatch[3];
    const kilograms = toKilograms(sourceValue, sourceUnit);
    const normalizedTarget = targetUnit.toLowerCase();
    const converted = normalizedTarget === "lb" || normalizedTarget === "lbs"
      ? kilograms * 2.20462262185
      : normalizedTarget === "mt" || normalizedTarget === "t" || normalizedTarget.startsWith("tonne")
        ? kilograms / 1000
        : kilograms;
    const targetLabel = normalizedTarget === "lb" || normalizedTarget === "lbs" ? "lb"
      : normalizedTarget === "mt" || normalizedTarget === "t" || normalizedTarget.startsWith("tonne") ? "mt" : "kg";
    if (Number.isFinite(converted)) {
      return sourceValue.toLocaleString("en-US") + " " + sourceUnit.toUpperCase()
        + " = " + converted.toLocaleString("en-US", { maximumFractionDigits: 4 }) + " " + targetLabel
        + "\nEquivalent: " + formatWeight(kilograms) + ". Confirm the unit against the source document.";
    }
  }

  const weightMatch = prompt.match(/gross(?:\s+weight)?\s*[:=]?\s*([\d,.]+)\s*(kg|kgs|lb|lbs|mt|t|tonnes?)\b[\s,;|\/-]{0,24}net(?:\s+weight)?\s*[:=]?\s*([\d,.]+)\s*(kg|kgs|lb|lbs|mt|t|tonnes?)\b/i);
  if (weightMatch) {
    const grossKg = toKilograms(Number(weightMatch[1].replace(/,/g, "")), weightMatch[2]);
    const netKg = toKilograms(Number(weightMatch[3].replace(/,/g, "")), weightMatch[4]);
    if (Number.isFinite(grossKg) && Number.isFinite(netKg)) {
      return "Weight comparison (normalized to kilograms):\nGross: " + formatWeight(grossKg)
        + "\nNet: " + formatWeight(netKg)
        + "\n" + (netKg > grossKg
          ? "Review required: net weight is greater than gross weight by " + formatWeight(netKg - grossKg) + "."
          : "Arithmetic check: net weight does not exceed gross weight. Confirm both values against the source documents.");
    }
  }

  const lower = prompt.toLowerCase();
  if (lower.includes("fob") || lower.includes("cif") || lower.includes("incoterm")) {
    return "FOB means the seller delivers the goods on board the vessel at the named port of shipment. Under CIF, the seller also arranges and pays the cost and insurance to the named destination port. Risk usually passes to the buyer when goods are on board in both cases. Check the exact Incoterms rule, named port and contract year. Kyrqen can flag a freight payment term that appears inconsistent, but it cannot decide what your contract means.";
  }
  if (lower.includes("check my pending file") || lower.includes("pending file")) {
    return workspaceFlagSummary(context);
  }
  if (lower.includes("check a master awb") || lower.includes("check an awb") || lower.includes("check awb")) {
    return "Paste the complete 11-digit Master Air Waybill number, including its 3-digit airline prefix. Kyrqen will calculate the serial-number Mod-7 check digit locally. House AWB references use a different forwarder-defined format.";
  }
  if (lower.includes("whatsapp") || lower.includes("wechat") || lower.includes("chat message")) {
    return "A concise four-language WhatsApp / WeChat correction draft is ready below. Choose a language, review the source details and copy it. The message is not sent.";
  }
  if (lower.includes("flag") || lower.includes("missing field") || lower.includes("why")) {
    return workspaceFlagSummary(context);
  }
  if (lower.includes("check a container")) {
    return "Paste the full 11-character container identifier (for example, MSKU9048215). I will check its ISO 6346 format and calculate the supplied check digit. A passing digit does not prove that the container is registered or physically present.";
  }
  if (lower.includes("link") || lower.includes("packing list") || lower.includes("bill of lading") || lower.includes("invoice")) {
    return "Link the packet using an explicit shared shipment identity, such as the same shipment reference, B/L number or container number. Open the source draft, use the existing-shipment association only when the evidence matches, then review the invoice and packing-list values against the B/L. Do not link documents merely because the shipper or destination looks similar. Kyrqen keeps each source file and its evidence visible for operator review.";
  }
  if (lower.includes("iso") || lower.includes("check digit")) {
    return "ISO 6346 uses the first ten characters of the container identifier (owner code, equipment category and serial) to calculate a weighted remainder. The eleventh character is the check digit. A match catches some transcription errors, but it does not prove that a container is registered or physically present. Paste an 11-character identifier and I will calculate its check digit.";
  }
  if (lower.includes("draft") || lower.includes("supplier") || lower.includes("email")) {
    return "I have prepared a correction-email draft using the latest pending document and its recorded review reason. Choose a language in the draft card below, then copy it for your own review.";
  }
  if (lower.includes("upload") || lower.includes("start")) {
    return "Start on Dashboard: choose a PDF or use the sample packet. Kyrqen extracts a draft, checks container identifiers and basic weight consistency, then keeps the record pending until an authorized operator reviews and approves it.";
  }
  return "I can diagnose the live review queue, explain source-document flags, calculate ISO 6346 check digits, compare gross and net weights, explain packet linking, and draft a supplier correction email. Ask one of those questions or choose a quick action.";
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
  const [usageCount, setUsageCount] = useState(0);
  const [usageDate, setUsageDate] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const messageSequence = useRef(0);
  const visibleMessages: Message[] = messages.length > 0
    ? messages
    : context
      ? [{ id: "welcome", role: "assistant", content: explainWorkspace(context) }]
      : [];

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

  function submitPrompt(value: string) {
    const prompt = value.trim();
    if (!prompt || !context) return;
    const sequence = messageSequence.current + 1;
    messageSequence.current = sequence;
    const userMessage: Message = { id: "user-" + sequence, role: "user", content: prompt };
    const lower = prompt.toLowerCase();
    const wantsChat = lower.includes("whatsapp") || lower.includes("wechat") || lower.includes("chat message");
    const wantsEmail = !wantsChat && (lower.includes("draft") || lower.includes("supplier") || lower.includes("email"));
    const assistantId = "assistant-" + sequence;
    if (usageCount >= 15 || sending) return;
    const assistantMessage: Message = {
      id: assistantId,
      role: "assistant",
      content: "Checking your question against the workspace and freight rules..."
    };
    const nextCount = usageCount + 1;
    setUsageCount(nextCount);
    window.localStorage.setItem("kyrqen-helper-date", usageDate || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" }));
    window.localStorage.setItem("kyrqen-helper-count", String(nextCount));
    setSending(true);
    setMessages((current) => [...current, userMessage, assistantMessage]);
    if (wantsEmail) setShowEmail(true);
    if (wantsChat) setShowChat(true);
    setInput("");
    fetch("/api/copilot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ prompt })
    }).then(async response => {
      const payload = await response.json();
      if (!response.ok || typeof payload.answer !== "string") throw new Error(payload.error || "The helper could not answer.");
      const sourceNote = payload.source === "local-rules" ? "\n\n[Local checks only. No AI service was available.]" : "";
      setMessages(current => current.map(message => message.id === assistantId ? { ...message, content: payload.answer + sourceNote } : message));
    }).catch((error) => {
      setMessages(current => current.map(message => message.id === assistantId ? { ...message, content: "I could not reach the helper service. Your workspace data is unchanged. " + (error instanceof Error ? error.message : "") } : message));
    }).finally(() => setSending(false));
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
          <div><span className="copilot-spark">✦</span><div><h2 id="copilot-title">Kyrqen Helper</h2><p>{context ? context.workspaceName + " · Your files and freight checks" : "Workspace assistant"}</p><small className="copilot-usage-pill">Free Plan: {Math.max(0, 15 - usageCount)} / 15 questions today</small></div></div>
          <button type="button" className="copilot-close" onClick={onClose} aria-label="Close Kyrqen Copilot">×</button>
        </header>
        {context ? (
          <div className="copilot-snapshot">
            <span><strong>{context.pendingCount}</strong> pending</span>
            <span><strong>{context.documentCount}</strong> documents</span>
            <span><strong>{context.discrepancyCount}</strong> open signals</span>
          </div>
        ) : <div className="copilot-loading" role="status">{contextError || "Loading workspace snapshot…"}</div>}
        <div className="copilot-messages" ref={scrollRef} aria-live="polite">
          {visibleMessages.map((message) => (
            <article className={"copilot-message copilot-message-" + message.role} key={message.id}>
              <span className="copilot-message-label">{message.role === "assistant" ? "KYRQEN" : "YOU"}</span>
              <p className={/[A-Z]{3}[UJZ][0-9]{7}|Weight comparison|Equivalent:/i.test(message.content) ? "copilot-message-output" : undefined}>{message.content}</p>
              {message.role === "assistant" ? <button type="button" onClick={() => copyText(message.id, message.content)}>{copied === message.id ? "Copied" : copied === "copy-error" ? "Copy unavailable" : "Copy"}</button> : null}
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
          {quickActions.map((action) => <button type="button" key={action} disabled={sending || usageCount >= 15} onClick={() => {
            if (action.toLowerCase().includes("whatsapp")) setShowChat(true);
            submitPrompt(action);
          }}>{action}</button>)}
        </div>
        {usageCount >= 15 ? <div className="copilot-loading" role="status">Daily free limit reached. Upgrade to Growth ($29/mo after beta) for unlimited questions. <button type="button" onClick={() => { window.localStorage.setItem("kyrqen-helper-count", "0"); setUsageCount(0); }}>Reset Beta Demo Limit</button></div> : null}
        <form className="copilot-input-row" onSubmit={handleSubmit}>
          <input value={input} onChange={(event) => setInput(event.target.value)} placeholder="Ask a question about your files or freight..." aria-label="Ask Kyrqen Helper" disabled={!context || sending || usageCount >= 15} />
          <button type="submit" disabled={!context || !input.trim() || sending || usageCount >= 15}>{sending ? "Checking..." : "Send"}</button>
        </form>
        <p className="copilot-disclaimer">AI answers may use an optional free text service. Local checks are exact where stated. Always check the source document before approval.</p>
      </aside>
    </div>
  );
}
