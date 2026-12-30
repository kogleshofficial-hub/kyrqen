"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "./LiveHealthStatus.module.css";

type DependencyStatus = "ok" | "not_configured" | "unreachable";
type HealthPayload = {
  service: string;
  status: "ok" | "degraded";
  checked_at: string;
  version: string | null;
  checks: {
    application: "ok";
    supabase_auth: DependencyStatus;
  };
};

type ViewState =
  | { kind: "loading" }
  | { kind: "available"; payload: HealthPayload }
  | { kind: "unavailable"; message: string };

const REQUEST_TIMEOUT_MS = 5_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseHealthPayload(value: unknown): HealthPayload | null {
  if (!isRecord(value) || !isRecord(value.checks)) return null;
  const checks = value.checks;
  const dependency = checks.supabase_auth;
  if (
    typeof value.service !== "string" ||
    (value.status !== "ok" && value.status !== "degraded") ||
    typeof value.checked_at !== "string" ||
    !Number.isFinite(Date.parse(value.checked_at)) ||
    !(typeof value.version === "string" || value.version === null) ||
    checks.application !== "ok" ||
    (dependency !== "ok" && dependency !== "not_configured" && dependency !== "unreachable")
  ) return null;

  return {
    service: value.service,
    status: value.status,
    checked_at: value.checked_at,
    version: value.version,
    checks: { application: "ok", supabase_auth: dependency }
  };
}

function dependencyLabel(status: DependencyStatus): string {
  if (status === "ok") return "Responding";
  if (status === "not_configured") return "Not configured";
  return "Unreachable";
}

export default function LiveHealthStatus() {
  const [state, setState] = useState<ViewState>({ kind: "loading" });
  const [refreshing, setRefreshing] = useState(true);

  const refresh = useCallback(async () => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch("/api/health", {
        method: "GET",
        cache: "no-store",
        headers: { Accept: "application/json" },
        signal: controller.signal
      });
      const body: unknown = await response.json().catch(() => null);
      const payload = parseHealthPayload(body);

      if (!payload) {
        setState({
          kind: "unavailable",
          message: "The health endpoint returned an unreadable response."
        });
      } else {
        setState({ kind: "available", payload });
      }
    } catch {
      setState({
        kind: "unavailable",
        message: controller.signal.aborted
          ? "The health check timed out. Try again."
          : "The health endpoint could not be reached. Try again."
      });
    } finally {
      window.clearTimeout(timeout);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const initialCheck = window.setTimeout(() => {
      void refresh();
    }, 0);
    return () => window.clearTimeout(initialCheck);
  }, [refresh]);

  const payload = state.kind === "available" ? state.payload : null;
  const healthy = payload?.status === "ok";

  return (
    <article className={styles.card} aria-busy={refreshing}>
      <div className={styles.header}>
        <div>
          <p className={styles.eyebrow}>LIVE CHECK · ON REQUEST</p>
          <h3>Application health</h3>
        </div>
        <span
          className={`${styles.badge} ${payload ? (healthy ? styles.good : styles.degraded) : styles.unknown}`}
          role="status"
        >
          {payload ? (healthy ? "Healthy" : "Degraded") : state.kind === "loading" ? "Checking" : "Unknown"}
        </span>
      </div>

      {payload ? (
        <>
          <dl className={styles.checks}>
            <div>
              <dt>Application</dt>
              <dd><span className={styles.okDot} />Responding</dd>
            </div>
            <div>
              <dt>Supabase Auth</dt>
              <dd className={payload.checks.supabase_auth === "ok" ? styles.valueGood : styles.valueWarning}>
                {dependencyLabel(payload.checks.supabase_auth)}
              </dd>
            </div>
          </dl>
          <p className={styles.meta}>
            Checked {new Date(payload.checked_at).toLocaleString()}
            {payload.version ? ` · ${payload.version.slice(0, 8)}` : ""}
          </p>
        </>
      ) : state.kind === "unavailable" ? (
        <p className={styles.message} role="alert">{state.message}</p>
      ) : (
        <p className={styles.message} aria-live="polite">Checking application and Supabase Auth…</p>
      )}

      <div className={styles.footer}>
        <button type="button" onClick={() => { setRefreshing(true); void refresh(); }} disabled={refreshing}>
          {refreshing ? "Checking…" : "Check again"}
        </button>
        <a href="/api/health" target="_blank" rel="noopener noreferrer">View JSON response ↗</a>
      </div>
      <p className={styles.disclaimer}>
        This checks application response and Supabase Auth only. It does not test document uploads, extraction providers, database writes, storage permissions or every customer workflow.
      </p>
    </article>
  );
}
