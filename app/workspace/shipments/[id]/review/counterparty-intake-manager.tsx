"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type IntakeToken = {
  id: string;
  label: string;
  recipient_email: string | null;
  max_files: number;
  max_total_bytes: number;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
};

type IntakeUpload = {
  id: string;
  file_name: string;
  file_size: number;
  contributor_name: string | null;
  contributor_email: string | null;
  contributor_note: string | null;
  status: string;
  document_id: string | null;
  created_at: string;
  completed_at: string | null;
};

type CreatedLink = {
  tokenId: string;
  path: string;
  expiresAt: string;
  maxFiles: number;
  maxTotalBytes: number;
};

function formatDate(value: string) {
  return new Date(value).toLocaleString("en-GB", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"
  });
}

function formatBytes(value: number) {
  if (value < 1024 * 1024) return (value / 1024).toFixed(0) + " KB";
  return (value / (1024 * 1024)).toFixed(1) + " MB";
}

export function CounterpartyIntakeManager({
  shipmentId,
  tokens,
  uploads
}: {
  shipmentId: string;
  tokens: IntakeToken[];
  uploads: IntakeUpload[];
}) {
  const router = useRouter();
  const [label, setLabel] = useState("Shipment document request");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [expiresInHours, setExpiresInHours] = useState("168");
  const [maxFiles, setMaxFiles] = useState("5");
  const [createdLink, setCreatedLink] = useState<CreatedLink | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyTokenId, setBusyTokenId] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  async function createLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setStatus("");
    setCreatedLink(null);
    setCopied(false);
    setBusy(true);

    try {
      const count = Number(maxFiles);
      const response = await fetch("/api/workspace/shipments/" + shipmentId + "/intake-links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label,
          recipientEmail,
          expiresInHours: Number(expiresInHours),
          maxFiles: count,
          maxTotalBytes: count * 4194304
        }),
        cache: "no-store"
      });

      const result = await response.json().catch(() => null) as CreatedLink & { error?: string } | null;
      if (!response.ok || !result?.path) {
        throw new Error(result?.error || "The intake link could not be created.");
      }

      setCreatedLink(result);
      setStatus("The private link has been created. Copy it now; the raw token is not stored or shown again.");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The intake link could not be created.");
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    if (!createdLink) return;
    const href = window.location.origin + createdLink.path;
    try {
      await navigator.clipboard.writeText(href);
      setCopied(true);
    } catch {
      setError("Clipboard access was unavailable. Copy the link from the text field.");
    }
  }

  async function revokeToken(tokenId: string) {
    setError("");
    setStatus("");
    setBusyTokenId(tokenId);
    try {
      const response = await fetch("/api/workspace/shipments/" + shipmentId + "/intake-links", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tokenId }),
        cache: "no-store"
      });
      const result = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(result?.error || "The intake link could not be revoked.");
      setStatus("Intake link revoked. Outstanding reservations can no longer be uploaded or completed.");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The intake link could not be revoked.");
    } finally {
      setBusyTokenId("");
    }
  }

  return (
    <section className="review-queue-panel counterparty-manager-panel">
      <div className="review-panel-header">
        <div>
          <span className="review-kicker">06 / COUNTERPARTY INTAKE</span>
          <h2>Request documents from partners</h2>
        </div>
        <span className="review-source-count">{tokens.length} LINKS · {uploads.filter((upload) => upload.status === "uploaded").length} RECEIVED</span>
      </div>

      <div className="counterparty-manager-body">
        <form className="counterparty-link-form" onSubmit={createLink}>
          <div className="counterparty-manager-intro">
            Create a shipment-scoped upload link for an exporter, consignee, supplier or other contributor. The token is shown once and can be revoked at any time.
          </div>
          <div className="counterparty-link-form-grid">
            <label>
              Link label
              <input value={label} onChange={(event) => setLabel(event.target.value)} minLength={2} maxLength={120} required/>
            </label>
            <label>
              Intended recipient email (optional)
              <input type="email" value={recipientEmail} onChange={(event) => setRecipientEmail(event.target.value)} maxLength={254}/>
            </label>
            <label>
              Expires after
              <select value={expiresInHours} onChange={(event) => setExpiresInHours(event.target.value)}>
                <option value="24">24 hours</option>
                <option value="72">3 days</option>
                <option value="168">7 days</option>
                <option value="336">14 days</option>
                <option value="720">30 days</option>
              </select>
            </label>
            <label>
              Maximum PDFs
              <select value={maxFiles} onChange={(event) => setMaxFiles(event.target.value)}>
                <option value="1">1 file</option>
                <option value="3">3 files</option>
                <option value="5">5 files</option>
                <option value="10">10 files</option>
                <option value="20">20 files</option>
              </select>
            </label>
          </div>
          <div className="counterparty-link-footnote">
            Each PDF is limited to 4 MiB. Total link capacity is limited to the selected file count. Uploaded files are stored as unapproved source documents.
          </div>
          <button className="button button-primary review-submit-button" type="submit" disabled={busy}>
            {busy ? "Creating private link…" : "Create counterparty intake link"}
          </button>
        </form>

        {createdLink ? (
          <div className="counterparty-created-link">
            <div>
              <span>PRIVATE LINK / DISPLAYED ONCE</span>
              <strong>Expires {formatDate(createdLink.expiresAt)}</strong>
            </div>
            <input readOnly value={windowSafeHref(createdLink.path)} aria-label="New counterparty intake link"/>
            <button type="button" className="button button-secondary" onClick={copyLink}>{copied ? "Copied" : "Copy link"}</button>
          </div>
        ) : null}

        {error ? <div className="review-banner review-banner-error" role="alert">{error}</div> : null}
        {status ? <div className="review-banner review-banner-success" role="status">{status}</div> : null}

        <div className="counterparty-link-list">
          <div className="counterparty-subheading">
            <strong>Existing intake links</strong>
            <span>Only token metadata is stored here; raw links cannot be recovered.</span>
          </div>
          {tokens.length ? tokens.map((token) => {
            const expired = new Date(token.expires_at).getTime() <= Date.now();
            const inactive = Boolean(token.revoked_at) || expired;
            return (
              <article className="counterparty-link-row" key={token.id}>
                <div className="counterparty-link-info">
                  <strong>{token.label}</strong>
                  <span>{token.recipient_email || "No recipient restriction"} · {token.max_files} files · {formatBytes(token.max_total_bytes)}</span>
                  <small>{token.revoked_at ? "Revoked " + formatDate(token.revoked_at) : expired ? "Expired " + formatDate(token.expires_at) : "Expires " + formatDate(token.expires_at)}</small>
                </div>
                <div className="counterparty-link-status">
                  <span className={inactive ? "counterparty-token-inactive" : "counterparty-token-active"}>{token.revoked_at ? "Revoked" : expired ? "Expired" : "Active"}</span>
                  {!inactive ? (
                    <button type="button" className="button button-secondary counterparty-revoke-button" onClick={() => revokeToken(token.id)} disabled={busyTokenId === token.id}>
                      {busyTokenId === token.id ? "Revoking…" : "Revoke"}
                    </button>
                  ) : null}
                </div>
              </article>
            );
          }) : (
            <div className="review-empty-state"><strong>No intake links created</strong><p>Create a private link when a partner needs to submit source PDFs for this shipment.</p></div>
          )}
        </div>

        <div className="counterparty-link-list">
          <div className="counterparty-subheading">
            <strong>Received contributions</strong>
            <span>Submissions remain unapproved until checked in the evidence workbench.</span>
          </div>
          {uploads.length ? uploads.map((upload) => (
            <article className="counterparty-link-row" key={upload.id}>
              <div className="counterparty-link-info">
                <strong>{upload.file_name}</strong>
                <span>{formatBytes(upload.file_size)} · {upload.contributor_name || "Guest contributor"}{upload.contributor_email ? " · " + upload.contributor_email : ""}</span>
                {upload.contributor_note ? <small>{upload.contributor_note}</small> : <small>{formatDate(upload.created_at)}</small>}
              </div>
              <div className="counterparty-link-status">
                <span className={upload.status === "uploaded" ? "counterparty-token-active" : "counterparty-token-inactive"}>
                  {upload.status === "uploaded" ? "Received / pending review" : upload.status}
                </span>
                {upload.document_id ? <small>Document registered</small> : null}
              </div>
            </article>
          )) : (
            <div className="review-empty-state"><strong>No partner files received</strong><p>Files submitted through these links will be listed here and added to the shipment's source documents.</p></div>
          )}
        </div>
      </div>
    </section>
  );
}

function windowSafeHref(path: string): string {
  // This runs during client rendering only; the server render uses a relative path.
  return typeof window === "undefined" ? path : window.location.origin + path;
}
