"use client";

import { useState } from "react";
import Link from "next/link";

export type InboxNotification = {
  id: string;
  organization_id: string;
  notification_type: string;
  title: string;
  body: string;
  document_ids: string[];
  created_at: string;
  read_at: string | null;
};

type Props = {
  notifications: InboxNotification[];
  organizationNames: Record<string, string>;
};

function formatDate(value: string): string {
  return new Date(value).toLocaleString("en-MY", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kuala_Lumpur"
  });
}

export default function NotificationInbox({ notifications, organizationNames }: Props) {
  const [rows, setRows] = useState(notifications);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function markRead(id: string) {
    setWorkingId(id);
    setError("");
    try {
      const response = await fetch("/api/workspace/notifications/" + encodeURIComponent(id) + "/read", {
        method: "PATCH",
        cache: "no-store",
        credentials: "same-origin"
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(typeof payload?.error === "string" ? payload.error : "The alert could not be updated.");
      setRows((current) => current.map((row) => row.id === id
        ? { ...row, read_at: new Date().toISOString() }
        : row));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The alert could not be updated.");
    } finally {
      setWorkingId(null);
    }
  }

  const unreadCount = rows.filter((row) => !row.read_at).length;

  return (
    <main className="inbox-shell">
      <header className="dashboard-header">
        <Link className="wordmark" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link>
        <nav className="ops-header-nav" aria-label="Workspace navigation">
          <Link href="/workspace/queue">Triage queue</Link>
          <Link href="/dashboard">Operations overview</Link>
          <Link href="/workspace/team">Team &amp; access</Link>
        </nav>
      </header>
      <section className="inbox-main">
        <div className="inbox-title-row">
          <div>
            <div className="eyebrow">WORKSPACE NOTIFICATIONS</div>
            <h1>Inbound packet alerts</h1>
            <p>Incoming email attachments are saved as private, unverified drafts. Nothing is committed to a shipment.</p>
          </div>
          <span className="inbox-unread-count">{unreadCount} unread</span>
        </div>
        {error ? <div className="dashboard-alert" role="alert">{error}</div> : null}
        {rows.length ? (
          <div className="inbox-list">
            {rows.map((row) => (
              <article className={row.read_at ? "inbox-card is-read" : "inbox-card is-unread"} key={row.id}>
                <div className="inbox-card-heading">
                  <div>
                    <span className="inbox-org-name">{organizationNames[row.organization_id] ?? "Workspace"}</span>
                    <h2>{row.title}</h2>
                    <time dateTime={row.created_at}>{formatDate(row.created_at)}</time>
                  </div>
                  <span className={row.read_at ? "inbox-status is-read" : "inbox-status is-unread"}>
                    {row.read_at ? "Read" : "New"}
                  </span>
                </div>
                <p>{row.body}</p>
                <div className="inbox-card-footer">
                  <div className="inbox-document-links">
                    {row.document_ids.map((id) => (
                      <Link key={id} href={"/workspace/review/" + id}>Review draft ↗</Link>
                    ))}
                    {!row.document_ids.length ? <span>No stored source documents were linked to this alert.</span> : null}
                  </div>
                  <div className="inbox-actions">
                    <Link className="button button-secondary" href="/workspace/queue">Open triage queue</Link>
                    {!row.read_at ? (
                      <button className="button button-primary" type="button" disabled={workingId === row.id} onClick={() => void markRead(row.id)}>
                        {workingId === row.id ? "Saving…" : "Mark as read"}
                      </button>
                    ) : null}
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="inbox-empty">
            <strong>No inbound packet alerts yet</strong>
            <p>When an email reaches your organization’s configured Kyrqen inbox, its PDF attachments will appear here as unverified drafts.</p>
            <Link className="button button-primary" href="/workspace/queue">Open triage queue</Link>
          </div>
        )}
      </section>
    </main>
  );
}
