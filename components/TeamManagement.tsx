"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";

type Organization = {
  id: string;
  name: string;
  slug: string;
  retention_days: number;
  plan_tier: string;
  billing_status: string;
  billing_period_end: string | null;
};
type WebhookEndpoint = {
  id: string;
  endpoint_url: string;
  description: string;
  event_types: string[];
  enabled: boolean;
  created_at: string;
  last_success_at: string | null;
  last_failure_at: string | null;
};
type TeamMember = {
  organization_id: string;
  user_id: string;
  role: string;
  created_at: string;
  email: string | null;
  email_confirmed: boolean;
  is_owner: boolean;
};
type Props = {
  organizations: Organization[];
  members: TeamMember[];
  currentUserId: string;
};

const ROLE_OPTIONS = [
  { value: "org_admin", label: "Organization administrator", description: "Manage team access and workspace settings." },
  { value: "senior_operator", label: "Senior operator", description: "Review evidence, resolve corrections and approve shipments." },
  { value: "junior_clerk", label: "Junior clerk", description: "Upload documents, inspect drafts and propose corrections. Cannot approve." },
  { value: "auditor", label: "Auditor", description: "Read-only access to shipment, source and audit records." },
  { value: "finance", label: "Finance", description: "Existing finance role." },
  { value: "viewer", label: "Viewer", description: "Existing read-only workspace role." }
] as const;

function labelForRole(role: string): string {
  if (role === "owner") return "Workspace owner";
  return ROLE_OPTIONS.find((option) => option.value === role)?.label ?? role.replaceAll("_", " ");
}

function memberState(member: TeamMember): string {
  if (member.is_owner) return "Owner";
  return member.email_confirmed ? "Account confirmed" : "Invitation pending sign-in";
}

export default function TeamManagement({ organizations, members, currentUserId }: Props) {
  const [organizationId, setOrganizationId] = useState(organizations[0]?.id ?? "");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<(typeof ROLE_OPTIONS)[number]["value"]>("junior_clerk");
  const initialRetention = organizations[0]?.retention_days;
  const [retentionDays, setRetentionDays] = useState<30 | 90 | 365>(
    initialRetention === 30 || initialRetention === 90 || initialRetention === 365
      ? initialRetention
      : 90
  );
  const [savingRetention, setSavingRetention] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [webhookDescription, setWebhookDescription] = useState("");
  const [webhooks, setWebhooks] = useState<WebhookEndpoint[]>([]);
  const [webhookBusy, setWebhookBusy] = useState(false);
  const [webhookSecret, setWebhookSecret] = useState("");
  const [webhookCopied, setWebhookCopied] = useState(false);
  const [billingBusy, setBillingBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [workingUserId, setWorkingUserId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const activeOrganization = organizations.find((organization) => organization.id === organizationId);
  const visibleMembers = useMemo(
    () => members.filter((member) => member.organization_id === organizationId),
    [members, organizationId]
  );

  useEffect(() => {
    let cancelled = false;
    async function loadWebhooks() {
      if (!organizationId) {
        setWebhooks([]);
        return;
      }
      try {
        const response = await fetch("/api/workspace/webhooks?organizationId=" + encodeURIComponent(organizationId), {
          method: "GET",
          cache: "no-store",
          credentials: "same-origin"
        });
        const payload = await response.json().catch(() => null);
        if (!response.ok) throw new Error(typeof payload?.error === "string" ? payload.error : "Webhook endpoints could not be loaded.");
        if (!cancelled) setWebhooks(Array.isArray(payload?.endpoints) ? payload.endpoints as WebhookEndpoint[] : []);
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "Webhook endpoints could not be loaded.");
      }
    }
    void loadWebhooks();
    return () => { cancelled = true; };
  }, [organizationId]);

  async function startCheckout(plan: "growth" | "enterprise") {
    if (!organizationId) return;
    setBillingBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/workspace/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ organizationId, plan })
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(typeof payload?.error === "string" ? payload.error : "Checkout could not be started.");
      if (typeof payload?.checkout_url !== "string") throw new Error("Stripe did not return a valid checkout URL.");
      window.location.assign(payload.checkout_url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Checkout could not be started.");
      setBillingBusy(false);
    }
  }

  async function createWebhook(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWebhookBusy(true);
    setError("");
    setNotice("");
    setWebhookSecret("");
    try {
      const response = await fetch("/api/workspace/webhooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ organizationId, endpointUrl: webhookUrl, description: webhookDescription })
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(typeof payload?.error === "string" ? payload.error : "Webhook endpoint could not be created.");
      setWebhookSecret(String(payload.signing_secret ?? ""));
      setNotice("Webhook endpoint created. Copy its signing secret now; it is not shown again.");
      setWebhookUrl("");
      setWebhookDescription("");
      const refreshed = await fetch("/api/workspace/webhooks?organizationId=" + encodeURIComponent(organizationId), { cache: "no-store" });
      const refreshedPayload = await refreshed.json().catch(() => null);
      if (refreshed.ok && Array.isArray(refreshedPayload?.endpoints)) setWebhooks(refreshedPayload.endpoints as WebhookEndpoint[]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Webhook endpoint could not be created.");
    } finally {
      setWebhookBusy(false);
    }
  }

  async function toggleWebhook(endpoint: WebhookEndpoint) {
    setWebhookBusy(true);
    setError("");
    try {
      const response = await fetch("/api/workspace/webhooks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ organizationId, endpointId: endpoint.id, enabled: !endpoint.enabled })
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(typeof payload?.error === "string" ? payload.error : "Webhook endpoint could not be updated.");
      setWebhooks((current) => current.map((item) => item.id === endpoint.id ? { ...item, enabled: !endpoint.enabled } : item));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Webhook endpoint could not be updated.");
    } finally {
      setWebhookBusy(false);
    }
  }

  async function removeWebhook(endpoint: WebhookEndpoint) {
    setWebhookBusy(true);
    setError("");
    try {
      const response = await fetch("/api/workspace/webhooks", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ organizationId, endpointId: endpoint.id })
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(typeof payload?.error === "string" ? payload.error : "Webhook endpoint could not be removed.");
      setWebhooks((current) => current.filter((item) => item.id !== endpoint.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Webhook endpoint could not be removed.");
    } finally {
      setWebhookBusy(false);
    }
  }

  async function copyWebhookSecret() {
    if (!webhookSecret) return;
    try {
      await navigator.clipboard.writeText(webhookSecret);
      setWebhookCopied(true);
    } catch {
      setError("Clipboard access is unavailable. Select and copy the signing secret manually.");
    }
  }

  async function saveRetention() {
    if (!organizationId) return;
    setSavingRetention(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/workspace/team/retention", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ organizationId, retentionDays })
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(typeof payload?.error === "string" ? payload.error : "The retention policy could not be updated.");
      setNotice("Source PDF retention is now " + retentionDays + " days. Existing unreviewed drafts are not eligible for automatic purge.");
      window.location.reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The retention policy could not be updated.");
    } finally {
      setSavingRetention(false);
    }
  }

  async function sendInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch("/api/workspace/team/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ organizationId, email, role })
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(typeof payload?.error === "string" ? payload.error : "The invitation could not be created.");
      setNotice("Invitation created for " + email + ". The member is assigned the " + labelForRole(role) + " role.");
      setEmail("");
      window.location.reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The invitation could not be created.");
    } finally {
      setBusy(false);
    }
  }

  async function changeRole(userId: string, nextRole: string) {
    setWorkingUserId(userId);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/workspace/team/invite", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ organizationId, userId, role: nextRole })
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(typeof payload?.error === "string" ? payload.error : "The role could not be changed.");
      setNotice("Member role updated to " + labelForRole(nextRole) + ".");
      window.location.reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The role could not be changed.");
    } finally {
      setWorkingUserId(null);
    }
  }

  async function removeMember(userId: string) {
    setWorkingUserId(userId);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/workspace/team/invite", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ organizationId, userId })
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(typeof payload?.error === "string" ? payload.error : "The member could not be removed.");
      setNotice("Workspace access removed.");
      window.location.reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The member could not be removed.");
    } finally {
      setWorkingUserId(null);
    }
  }

  return (
    <main className="team-shell">
      <header className="dashboard-header">
        <Link className="wordmark" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link>
        <div className="dashboard-user">
          <Link className="button button-secondary" href="/dashboard">Operations</Link>
          <Link className="button button-secondary" href="/workspace/queue">Triage queue</Link>
          <Link className="button button-secondary" href="/workspace/notifications">Inbox alerts</Link>
        </div>
      </header>

      <section className="team-main">
        <div className="team-title-row">
          <div>
            <div className="eyebrow">WORKSPACE GOVERNANCE</div>
            <h1>Team &amp; access</h1>
            <p>Assign operational permissions without turning every teammate into an approver.</p>
          </div>
          <div className="team-member-count">{visibleMembers.length} member(s)</div>
        </div>

        {error ? <div className="dashboard-alert" role="alert">{error}</div> : null}
        {notice ? <div className="dashboard-alert" role="status">{notice}</div> : null}

        <section className="panel team-invite-panel">
          <div className="panel-header"><h2>Invite a teammate</h2><span>OWNER / ADMIN ONLY</span></div>
          <form className="team-invite-form" onSubmit={sendInvitation}>
            <label>
              <span className="field-label">Workspace</span>
              <select
                className="upload-select"
                value={organizationId}
                onChange={(event) => {
                  const nextId = event.target.value;
                  const nextOrganization = organizations.find((organization) => organization.id === nextId);
                  setOrganizationId(nextId);
                  if (nextOrganization && [30,90,365].includes(nextOrganization.retention_days)) {
                    setRetentionDays(nextOrganization.retention_days as 30 | 90 | 365);
                  }
                }}
              >
                {organizations.map((organization) => <option value={organization.id} key={organization.id}>{organization.name}</option>)}
              </select>
            </label>
            <label>
              <span className="field-label">Work email</span>
              <input className="upload-select" type="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="teammate@company.com" autoComplete="email" />
            </label>
            <label>
              <span className="field-label">Workspace role</span>
              <select className="upload-select" value={role} onChange={(event) => setRole(event.target.value as typeof role)}>
                {ROLE_OPTIONS.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
              </select>
            </label>
            <button className="button button-primary" type="submit" disabled={busy || !organizationId || !email.trim()}>
              {busy ? "Creating invitation…" : "Send invitation"}
            </button>
          </form>
          <p className="team-invite-note">The Supabase Auth email service must be configured for invitation delivery. Owner is not an assignable invite role. An invitation is separate from shipment approval authority.</p>
          <div className="team-role-reference">
            {ROLE_OPTIONS.slice(0, 4).map((option) => (
              <div key={option.value}>
                <strong>{option.label}</strong>
                <span>{option.description}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="panel team-billing-panel">
          <div className="panel-header"><h2>Plan &amp; billing</h2><span>VERIFIED PROVIDER EVENTS ONLY</span></div>
          <div className="team-billing-content">
            <div className="team-billing-current">
              <span>Current plan</span>
              <strong>{activeOrganization?.plan_tier?.replaceAll("_", " ") ?? "starter free"}</strong>
              <small>Billing status: {activeOrganization?.billing_status ?? "free"}
                {activeOrganization?.billing_period_end ? " · period ends " + activeOrganization.billing_period_end.slice(0,10) : ""}
              </small>
            </div>
            <div className="team-billing-options">
              <article>
                <div><strong>Growth</strong><span>500 packets · 5,000 OCR pages · 15 seats / month</span></div>
                <button className="button button-secondary" type="button" disabled={billingBusy || activeOrganization?.plan_tier === "growth"} onClick={() => void startCheckout("growth")}>
                  {billingBusy ? "Opening…" : "Choose Growth"}
                </button>
              </article>
              <article>
                <div><strong>Enterprise</strong><span>Negotiated limits and operational onboarding</span></div>
                <button className="button button-secondary" type="button" disabled={billingBusy || activeOrganization?.plan_tier === "enterprise"} onClick={() => void startCheckout("enterprise")}>
                  {billingBusy ? "Opening…" : "Choose Enterprise"}
                </button>
              </article>
            </div>
          </div>
          <p className="team-invite-note">A plan changes only after a signature-verified Stripe subscription event. Checkout is unavailable until the Stripe secret, webhook secret and price IDs are configured on the production deployment. No payment or plan change is simulated.</p>
        </section>

        <section className="panel team-retention-panel">
          <div className="panel-header"><h2>Source document retention</h2><span>OWNER / ADMIN ONLY</span></div>
          <div className="team-retention-content">
            <div>
              <strong>Automatically purge reviewed source PDFs</strong>
              <p>Approved and rejected source PDFs older than this window are removed from private storage. Extracted fields, source evidence, shipment records and audit history remain. Unreviewed drafts are never auto-purged.</p>
            </div>
            <label>
              <span className="field-label">Retention window</span>
              <select className="upload-select" value={retentionDays} onChange={(event) => setRetentionDays(Number(event.target.value) as 30 | 90 | 365)}>
                <option value={30}>30 days</option>
                <option value={90}>90 days</option>
                <option value={365}>365 days</option>
              </select>
            </label>
            <button className="button button-primary" type="button" disabled={savingRetention || !organizationId} onClick={() => void saveRetention()}>
              {savingRetention ? "Saving…" : "Save retention"}
            </button>
          </div>
        </section>

        <section className="panel team-webhook-panel">
          <div className="panel-header"><h2>Outbound webhooks</h2><span>OWNER / ADMIN ONLY</span></div>
          <form className="team-webhook-form" onSubmit={createWebhook}>
            <label>
              <span className="field-label">HTTPS destination</span>
              <input className="upload-select" type="url" required value={webhookUrl} onChange={(event) => setWebhookUrl(event.target.value)} placeholder="https://integrations.example.com/kyrqen" />
            </label>
            <label>
              <span className="field-label">Description</span>
              <input className="upload-select" maxLength={120} value={webhookDescription} onChange={(event) => setWebhookDescription(event.target.value)} placeholder="Warehouse system" />
            </label>
            <div className="team-webhook-event"><strong>Event</strong><span>shipment.approved</span><small>Triggered only after an authorized operator commits a shipment.</small></div>
            <button className="button button-primary" type="submit" disabled={webhookBusy || !organizationId || !webhookUrl.trim()}>
              {webhookBusy ? "Saving…" : "Add webhook"}
            </button>
          </form>
          <p className="team-invite-note">Destinations must resolve to public IP addresses over HTTPS. Each signing secret is shown only once. The delivery worker requires KYRQEN_WEBHOOK_ENCRYPTION_KEY and CRON_SECRET in Vercel.</p>
          {webhookSecret ? (
            <div className="team-webhook-secret">
              <strong>Signing secret · copy now</strong>
              <code>{webhookSecret}</code>
              <button className="button button-secondary" type="button" onClick={() => void copyWebhookSecret()}>{webhookCopied ? "Copied" : "Copy secret"}</button>
            </div>
          ) : null}
          <div className="team-webhook-list">
            {webhooks.map((endpoint) => (
              <div className="team-webhook-row" key={endpoint.id}>
                <div>
                  <strong>{endpoint.description || endpoint.endpoint_url}</strong>
                  <span>{endpoint.endpoint_url}</span>
                  <small>{endpoint.enabled ? "Enabled" : "Paused"} · {endpoint.event_types.join(", ")} · {endpoint.last_success_at ? "Last success " + endpoint.last_success_at.slice(0,16).replace("T"," ") : "No successful delivery yet"}</small>
                </div>
                <div className="team-webhook-actions">
                  <button className="button button-secondary" type="button" disabled={webhookBusy} onClick={() => void toggleWebhook(endpoint)}>{endpoint.enabled ? "Pause" : "Enable"}</button>
                  <button className="button button-secondary team-remove-button" type="button" disabled={webhookBusy} onClick={() => void removeWebhook(endpoint)}>Remove</button>
                </div>
              </div>
            ))}
            {!webhooks.length ? <div className="team-webhook-empty">No outbound webhooks configured.</div> : null}
          </div>
        </section>

        <section className="panel team-members-panel">
          <div className="panel-header"><h2>Workspace members</h2><span>{activeOrganization?.name ?? "Select a workspace"}</span></div>
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr><th>Member</th><th>Role</th><th>Access status</th><th>Membership</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {visibleMembers.map((member) => {
                  const isCurrentUser = member.user_id === currentUserId;
                  const isProtected = member.is_owner;
                  return (
                    <tr key={member.user_id}>
                      <td>
                        <strong>{member.email ?? "Member account"}</strong>
                        <small>{isCurrentUser ? "You" : member.user_id.slice(0, 8) + "…"}</small>
                      </td>
                      <td>
                        {isProtected ? (
                          <span className="team-role-label">{labelForRole(member.role)}</span>
                        ) : (
                          <select
                            className="upload-select team-role-select"
                            value={member.role}
                            disabled={workingUserId === member.user_id}
                            onChange={(event) => void changeRole(member.user_id, event.target.value)}
                            aria-label={"Change role for " + (member.email ?? member.user_id)}
                          >
                            {ROLE_OPTIONS.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
                          </select>
                        )}
                      </td>
                      <td><span className={member.email_confirmed ? "team-state-active" : "team-state-pending"}>{memberState(member)}</span></td>
                      <td>{member.created_at.slice(0, 10)}</td>
                      <td>
                        {isProtected ? <span className="team-protected">Protected</span> : (
                          <button
                            className="button button-secondary team-remove-button"
                            type="button"
                            disabled={workingUserId === member.user_id}
                            onClick={() => void removeMember(member.user_id)}
                          >
                            {workingUserId === member.user_id ? "Working…" : "Remove"}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {visibleMembers.length === 0 ? <tr><td colSpan={5}>No members found for this workspace.</td></tr> : null}
              </tbody>
            </table>
          </div>
          <p className="team-invite-note">Workspace owner accounts are protected. The database also prevents removal or demotion of the last administrator.</p>
        </section>
      </section>
    </main>
  );
}
