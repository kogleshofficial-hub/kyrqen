"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Organization = { id: string; name: string; slug: string };
type Conversation = { id: string; title: string; created_at: string; updated_at: string };
type Message = { id: string; role: "user" | "assistant"; content: string; model?: string | null; created_at?: string };

type Props = { organizations: Organization[] };

const quickPrompts = [
  "Help me design a reliable B2B SaaS onboarding flow.",
  "Review a software architecture and identify its risks.",
  "Explain how freight forwarding operations work at a high level.",
  "Build a practical product roadmap for a small SaaS team."
];

function localId() {
  return "local-" + Math.random().toString(36).slice(2);
}

async function readError(response: Response) {
  try {
    const body = await response.json() as { error?: string };
    return body.error ?? "The request could not be completed.";
  } catch {
    return "The request could not be completed.";
  }
}

export function AeroChat({ organizations }: Props) {
  const [organizationId, setOrganizationId] = useState(organizations[0]?.id ?? "");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [sending, setSending] = useState(false);
  const [includeWorkspaceContext, setIncludeWorkspaceContext] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const currentOrganization = useMemo(
    () => organizations.find((item) => item.id === organizationId),
    [organizations, organizationId]
  );

  const fetchConversations = useCallback(async (orgId: string) => {
    if (!orgId) return [] as Conversation[];
    const response = await fetch("/api/aero/chat?organizationId=" + encodeURIComponent(orgId), {
      cache: "no-store"
    });
    if (!response.ok) throw new Error(await readError(response));
    const payload = await response.json() as { conversations: Conversation[] };
    return payload.conversations ?? [];
  }, []);

  const loadConversation = useCallback(async (orgId: string, id: string) => {
    setLoadingHistory(true);
    setError(null);
    try {
      const query = new URLSearchParams({ organizationId: orgId, conversationId: id });
      const response = await fetch("/api/aero/chat?" + query.toString(), { cache: "no-store" });
      if (!response.ok) throw new Error(await readError(response));
      const payload = await response.json() as { messages: Message[] };
      setMessages(payload.messages ?? []);
      setConversationId(id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load this conversation.");
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchConversations(organizationId)
      .then((items) => {
        if (active) setConversations(items);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load conversations.");
      });
    return () => {
      active = false;
    };
  }, [organizationId, fetchConversations]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, sending]);

  function startNewConversation() {
    setConversationId(null);
    setMessages([]);
    setError(null);
  }

  function changeOrganization(nextOrganizationId: string) {
    setOrganizationId(nextOrganizationId);
    setConversationId(null);
    setMessages([]);
    setConversations([]);
    setIncludeWorkspaceContext(false);
    setError(null);
  }

  async function deleteConversation(item: Conversation) {
    if (sending || !window.confirm("Delete this conversation and its saved messages? This cannot be undone.")) return;
    setError(null);
    try {
      const query = new URLSearchParams({
        organizationId,
        conversationId: item.id
      });
      const response = await fetch("/api/aero/chat?" + query.toString(), {
        method: "DELETE",
        headers: { "x-kyrqen-request": "1" }
      });
      if (!response.ok) throw new Error(await readError(response));
      setConversations((current) => current.filter((conversation) => conversation.id !== item.id));
      if (conversationId === item.id) {
        setConversationId(null);
        setMessages([]);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to delete this conversation.");
    }
  }

  async function sendMessage(value?: string) {
    const content = (value ?? draft).trim();
    if (!content || sending || !organizationId) return;

    const includeContextForThisMessage = includeWorkspaceContext;
    setIncludeWorkspaceContext(false);
    setDraft("");
    setError(null);
    setSending(true);
    const userMessage: Message = {
      id: localId(),
      role: "user",
      content
    };
    const assistantMessage: Message = {
      id: localId(),
      role: "assistant",
      content: ""
    };
    setMessages((current) => [...current, userMessage, assistantMessage]);

    try {
      const response = await fetch("/api/aero/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-kyrqen-request": "1"
        },
        body: JSON.stringify({
          organizationId,
          conversationId: conversationId ?? undefined,
          message: content,
          includeWorkspaceContext: includeContextForThisMessage
        })
      });

      if (!response.ok) throw new Error(await readError(response));
      if (!response.body) throw new Error("Streaming is not available in this browser.");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let streamError: string | null = null;

      const handleEvent = (raw: string) => {
        const line = raw.split("\n").find((item) => item.startsWith("data: "));
        if (!line) return;
        let event: { type?: string; conversationId?: string; title?: string; delta?: string; message?: string };
        try {
          event = JSON.parse(line.slice(6)) as typeof event;
        } catch {
          return;
        }

        if (event.type === "meta" && event.conversationId) {
          setConversationId(event.conversationId);
          setConversations((current) => {
            const next = current.filter((item) => item.id !== event.conversationId);
            return [{
              id: event.conversationId!,
              title: event.title ?? content.slice(0, 90),
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString()
            }, ...next].slice(0, 40);
          });
        } else if (event.type === "delta" && event.delta) {
          setMessages((current) => current.map((item, index) =>
            index === current.length - 1 ? { ...item, content: item.content + event.delta } : item
          ));
        } else if (event.type === "error") {
          streamError = event.message ?? "AERO could not complete the response.";
        }
      };

      while (true) {
        const { value: chunk, done } = await reader.read();
        buffer += decoder.decode(chunk, { stream: !done });
        let boundary = buffer.indexOf("\n\n");
        while (boundary !== -1) {
          const frame = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          handleEvent(frame);
          boundary = buffer.indexOf("\n\n");
        }
        if (done) break;
      }

      if (streamError) throw new Error(streamError);
      const refreshedConversations = await fetchConversations(organizationId);
      setConversations(refreshedConversations);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "AERO could not send this message.";
      setError(message);
      setMessages((current) => current.map((item, index) =>
        index === current.length - 1 && !item.content
          ? { ...item, content: "I could not complete that response. " + message }
          : item
      ));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="aero-workspace">
      <aside className="aero-sidebar">
        <div className="aero-sidebar-top">
          <label htmlFor="aero-org">WORKSPACE</label>
          <select
            id="aero-org"
            value={organizationId}
            onChange={(event) => changeOrganization(event.target.value)}
          >
            {organizations.map((item) => (
              <option key={item.id} value={item.id}>{item.name}</option>
            ))}
          </select>
          <button className="button button-primary aero-new-chat" type="button" onClick={startNewConversation}>
            + New conversation
          </button>
        </div>

        <div className="aero-history-label">YOUR CONVERSATIONS</div>
        <div className="aero-history-list">
          {conversations.length === 0 ? (
            <p className="aero-history-empty">Your conversations will appear here.</p>
          ) : conversations.map((item) => (
            <div className="aero-history-row" key={item.id}>
              <button
                className={"aero-history-item" + (conversationId === item.id ? " active" : "")}
                type="button"
                onClick={() => loadConversation(organizationId, item.id)}
              >
                <span>{item.title}</span>
                <small>{new Date(item.updated_at).toLocaleDateString()}</small>
              </button>
              <button
                className="aero-history-delete"
                type="button"
                aria-label={"Delete conversation: " + item.title}
                title="Delete conversation"
                onClick={() => void deleteConversation(item)}
                disabled={sending}
              >
                ×
              </button>
            </div>
          ))}
        </div>
        <div className="aero-sidebar-foot">PRIVATE TO YOUR ACCOUNT</div>
      </aside>

      <section className="aero-chat-panel">
        <div className="aero-chat-topline">
          <div>
            <strong>AERO</strong>
            <span>Reasoning assistant · {currentOrganization?.name ?? "Workspace"}</span>
          </div>
          <span className="aero-mode-indicator"><i /> READY</span>
        </div>

        <div className="aero-messages" aria-live="polite">
          {messages.length === 0 && !loadingHistory ? (
            <div className="aero-welcome">
              <div className="aero-orb"><span>A</span></div>
              <div className="eyebrow">KYRQEN INTELLIGENCE</div>
              <h2>Think clearly.<br /><span>Move with evidence.</span></h2>
              <p>Ask AERO to reason through a business decision, explain a technical concept, review an architecture or help plan your next step.</p>
              <div className="aero-prompts">
                {quickPrompts.map((prompt) => (
                  <button key={prompt} type="button" onClick={() => sendMessage(prompt)} disabled={sending}>
                    {prompt}<span>↗</span>
                  </button>
                ))}
              </div>
            </div>
          ) : loadingHistory ? (
            <div className="aero-loading">Loading conversation…</div>
          ) : messages.map((item) => (
            <article key={item.id} className={"aero-message aero-message-" + item.role}>
              <div className="aero-message-label">{item.role === "user" ? "YOU" : "AERO"}</div>
              <div className="aero-message-content">{item.content || (sending ? "Thinking…" : "")}</div>
            </article>
          ))}
          <div ref={bottomRef} />
        </div>

        {error ? <div className="aero-error" role="alert">{error}</div> : null}

        <form
          className="aero-composer"
          onSubmit={(event) => {
            event.preventDefault();
            void sendMessage();
          }}
        >
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Ask AERO anything about your work…"
            rows={3}
            maxLength={12_000}
            disabled={sending}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void sendMessage();
              }
            }}
          />
          <label className="aero-context-consent">
            <input
              type="checkbox"
              checked={includeWorkspaceContext}
              onChange={(event) => setIncludeWorkspaceContext(event.target.checked)}
              disabled={sending}
            />
            <span>
              <strong>Use Kyrqen workspace data for this message</strong>
              <small>Optional, off by default. Sends a bounded, read-only shipment, document-status and tracking snapshot to Cloudflare Workers AI. Consent resets after sending.</small>
            </span>
          </label>
          <div className="aero-composer-footer">
            <span>Enter to send · Shift + Enter for a new line</span>
            <button className="button button-primary" type="submit" disabled={sending || !draft.trim()}>
              {sending ? "Thinking…" : "Send to AERO ↗"}
            </button>
          </div>
        </form>

        <div className="aero-provider-notice">
          Conversations are saved in your private Kyrqen account and processed by an open-weight model hosted by Cloudflare Workers AI under Kyrqen’s configured account. The Free plan has a limited daily allowance. Workspace data is included only when you explicitly opt in for a message. Do not submit confidential client information without your organisation’s approval.
        </div>
      </section>
    </div>
  );
}
