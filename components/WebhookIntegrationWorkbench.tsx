"use client";

import { useEffect, useState, type FormEvent } from "react";

type Organization = { id: string; name: string; slug: string };
type Endpoint = {
  id: string;
  organization_id: string;
  endpoint_url: string;
  description: string;
  event_types: string[];
  enabled: boolean;
  created_at: string;
  last_success_at: string | null;
  last_failure_at: string | null;
};

type Props = {
  organizations: Organization[];
  inboundDomain: string | null;
  inboundProviderConfigured: boolean;
};

export default function WebhookIntegrationWorkbench({ organizations, inboundDomain, inboundProviderConfigured }: Props) {
  const [endpoints, setEndpoints] = useState<Endpoint[]>([]);
  const [organizationId, setOrganizationId] = useState(organizations[0]?.id ?? "");
  const [endpointUrl, setEndpointUrl] = useState("");
  const [description, setDescription] = useState("");
  const [signingSecret, setSigningSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    const response = await fetch("/api/workspace/integrations/webhooks", { cache: "no-store" });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error ?? "Webhook endpoints could not be loaded.");
    setEndpoints(Array.isArray(payload.endpoints) ? payload.endpoints as Endpoint[] : []);
  }

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/workspace/integrations/webhooks", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error ?? "Webhook endpoints could not be loaded.");
        return payload;
      })
      .then((payload) => {
        if (!cancelled) setEndpoints(Array.isArray(payload.endpoints) ? payload.endpoints as Endpoint[] : []);
      })
      .catch((caught) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "Could not load endpoints.");
      });
    return () => { cancelled = true; };
  }, []);

  async function createEndpoint(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    setSigningSecret("");
    try {
      const response = await fetch("/api/workspace/integrations/webhooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationId, endpointUrl, description })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error ?? "Webhook endpoint could not be created.");
      setSigningSecret(String(payload.signing_secret ?? ""));
      setMessage("Endpoint created. Copy the signing secret now; it cannot be retrieved again.");
      setEndpointUrl("");
      setDescription("");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Webhook endpoint could not be created.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleEndpoint(endpoint: Endpoint) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/workspace/integrations/webhooks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId: endpoint.organization_id,
          endpointId: endpoint.id,
          enabled: !endpoint.enabled
        })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error ?? "Endpoint setting could not be changed.");
      await load();
      setMessage(endpoint.enabled ? "Endpoint disabled." : "Endpoint enabled.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Endpoint setting could not be changed.");
    } finally {
      setBusy(false);
    }
  }

  async function copySecret() {
    if (!signingSecret) return;
    try {
      await navigator.clipboard.writeText(signingSecret);
      setMessage("Signing secret copied.");
    } catch {
      setError("Clipboard access was blocked. Select and copy the secret manually before leaving this page.");
    }
  }

  return (
    <div className="protection-workbench">
      {message ? <div className="protection-message" role="status">{message}</div> : null}
      {error ? <div className="protection-error" role="alert">{error}</div> : null}

      <section className="protection-intro panel">
        <div className="eyebrow">KYRQEN PRO / CONNECTIVITY</div>
        <h1>Verified events. Controlled delivery.</h1>
        <p>Freight paperwork, made operational. Draft first. Verify next. Commit last. Operator approval controls every shipment write.</p>
        <small>Webhook events are emitted after authorized shipment approval. Draft extraction and unreviewed changes are never sent as committed shipment events.</small>
      </section>

      <section className="protection-section">
        <div className="protection-heading">
          <div><div className="eyebrow">01 / OUTBOUND EVENT DELIVERY</div><h2>Webhook endpoints</h2></div>
          <span>{endpoints.length} configured</span>
        </div>

        <div className="protection-grid">
          <div className="panel protection-card">
            <h3>Add an endpoint</h3>
            <p>Subscribe to <strong>shipment.approved</strong>. Delivery is signed with HMAC-SHA256 and retried from the durable outbox after temporary failures.</p>
            <form onSubmit={createEndpoint}>
              <label>Workspace
                <select value={organizationId} onChange={(event) => setOrganizationId(event.target.value)} required>
                  {organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}
                </select>
              </label>
              <label>HTTPS destination URL
                <input type="url" required maxLength={2000} value={endpointUrl} onChange={(event) => setEndpointUrl(event.target.value)} placeholder="https://your-system.example.com/webhooks/kyrqen" />
              </label>
              <label>Description
                <input maxLength={160} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Operations integration" />
              </label>
              <button className="button button-primary" type="submit" disabled={busy || !organizationId}>Create signing endpoint</button>
            </form>
            {signingSecret ? (
              <div className="panel protection-source" style={{ marginTop: 16 }}>
                <strong>Copy this signing secret now</strong>
                <p><code>{signingSecret}</code></p>
                <button className="button button-secondary" type="button" onClick={() => void copySecret()}>Copy signing secret</button>
                <small>The secret is not shown again. Store it in your receiving system&apos;s secret manager.</small>
              </div>
            ) : null}
          </div>

          <div className="panel protection-card">
            <h3>Delivery contract</h3>
            <p>Every request contains an event ID, event name, workspace ID, creation timestamp and payload.</p>
            <ul>
              <li><code>X-Kyrqen-Event</code>: event name</li>
              <li><code>X-Kyrqen-Delivery</code>: unique delivery identifier</li>
              <li><code>X-Kyrqen-Timestamp</code>: Unix timestamp in seconds</li>
              <li><code>X-Kyrqen-Signature</code>: <code>sha256=HMAC(secret, timestamp + &quot;.&quot; + rawBody)</code></li>
              <li><code>Idempotency-Key</code>: stable event/delivery identifier</li>
            </ul>
            <small>Receivers should verify signatures using the exact raw request body, reject stale timestamps, and deduplicate by delivery ID. A 2xx response acknowledges delivery.</small>
          </div>
        </div>

        <div className="panel protection-card">
          <h3>Configured endpoints</h3>
          {endpoints.length ? (
            <div className="protection-list">
              {endpoints.map((endpoint) => {
                const organization = organizations.find((item) => item.id === endpoint.organization_id);
                return (
                  <article className="protection-list-item" key={endpoint.id}>
                    <div>
                      <strong>{organization?.name ?? "Workspace"}</strong>
                      <small>{endpoint.description || "No description"} · {endpoint.event_types.join(", ")}</small>
                      <p><code>{endpoint.endpoint_url}</code></p>
                      <small>Created {new Date(endpoint.created_at).toLocaleString()}</small>
                    </div>
                    <div className="protection-source">
                      <span className={endpoint.enabled ? "protection-pill is-cleared" : "protection-pill is-hold"}>
                        {endpoint.enabled ? "Enabled" : "Disabled"}
                      </span>
                      <small>Last success: {endpoint.last_success_at ? new Date(endpoint.last_success_at).toLocaleString() : "Not delivered yet"}</small>
                      <small>Last failure: {endpoint.last_failure_at ? new Date(endpoint.last_failure_at).toLocaleString() : "None recorded"}</small>
                      <button className="button button-quiet" type="button" disabled={busy} onClick={() => void toggleEndpoint(endpoint)}>
                        {endpoint.enabled ? "Disable endpoint" : "Enable endpoint"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : <p className="protection-empty">No webhook endpoints are configured yet.</p>}
        </div>
      </section>

      <section className="protection-section">
        <div className="protection-heading">
          <div><div className="eyebrow">02 / ZERO-TOUCH INTAKE</div><h2>Tenant email inboxes</h2></div>
          <span>{inboundDomain && inboundProviderConfigured ? "Setup configured" : "Setup required"}</span>
        </div>
        <div className="panel protection-card">
          {!inboundDomain ? (
            <>
              <strong>Receiving domain not configured</strong>
              <p>Tenant email addresses are not active. Configure a domain that your organisation controls, publish the email provider&apos;s MX records, and set the verified domain in Vercel as <code>KYRQEN_INBOUND_DOMAIN</code>.</p>
            </>
          ) : !inboundProviderConfigured ? (
            <>
              <strong>Inbound provider credentials are missing</strong>
              <p>The receiving domain is configured as <code>{inboundDomain}</code>, but no complete Postmark or Resend credential pair is present. Add the provider credentials to Vercel before advertising these inboxes.</p>
            </>
          ) : (
            <>
              <strong>Routing addresses can be generated</strong>
              <p>These addresses follow the tenant slug convention. They become operational only after the provider, MX records and webhook are configured and a test email creates a pending draft.</p>
            </>
          )}
          {inboundDomain ? (
            <div className="protection-list">
              {organizations.map((organization) => (
                <article className="protection-list-item" key={organization.id}>
                  <div>
                    <strong>{organization.name}</strong>
                    <small>Tenant-specific recipient</small>
                  </div>
                  <div className="protection-source">
                    <code>packets@{organization.slug}.{inboundDomain}</code>
                    <small>{inboundProviderConfigured ? "Credentials detected · DNS and delivery still require verification" : "Not active · provider setup incomplete"}</small>
                  </div>
                </article>
              ))}
            </div>
          ) : null}
          <small>Inbound attachments are stored privately as source candidates. A unique shipment reference may suggest a match, but it never approves a document or edits operational shipment data.</small>
        </div>
      </section>

      <section className="protection-section">
        <div className="protection-heading">
          <div><div className="eyebrow">03 / PARTNER FORMATS</div><h2>Shipment packet exports</h2></div>
        </div>
        <div className="panel protection-card">
          <p>Open a verified shipment and select JSON, CSV, XML or generic UN/EDIFACT IFTMIN D.96A candidate export. Native CargoWise, Magaya, SAP and Oracle profiles require the partner&apos;s current API, schema and implementation guide.</p>
          <small>EDIFACT output is a starting interchange map, not a certified country or carrier customs filing. Validate segment requirements and partner-specific identifiers before sending it to a live endpoint.</small>
        </div>
      </section>
    </div>
  );
}
