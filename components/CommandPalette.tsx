"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import styles from "./CommandPalette.module.css";

type PaletteItem = {
  id: string;
  label: string;
  description: string;
  href: string;
  group: string;
};

type SearchPayload = {
  results?: Array<{
    id: string;
    label: string;
    description: string;
    href: string;
    kind: "shipment" | "document";
  }>;
  error?: string;
  partial?: boolean;
};

const COMMANDS: PaletteItem[] = [
  { id: "dashboard", label: "Operations overview", description: "Workspace metrics and recent activity", href: "/dashboard", group: "NAVIGATION" },
  { id: "inbox", label: "Intake inbox", description: "New source documents and operator notifications", href: "/workspace/inbox", group: "NAVIGATION" },
  { id: "queue", label: "Triage queue", description: "Review pending source documents", href: "/workspace/queue", group: "NAVIGATION" },
  { id: "vault", label: "Shipment vault", description: "Browse recorded shipment documents", href: "/workspace/vault", group: "NAVIGATION" },
  { id: "suppliers", label: "Supplier ledger", description: "Evidence-linked counterparty activity", href: "/workspace/suppliers", group: "NAVIGATION" },
  { id: "invoice-audit", label: "Carrier invoice audit", description: "Compare recorded quote and vendor charge lines", href: "/workspace/invoice-audit", group: "NAVIGATION" },
  { id: "protection", label: "Financial protection", description: "Free-time watches, tariff research and trade-risk review", href: "/workspace/protection", group: "NAVIGATION" },
  { id: "supplier-risk", label: "Supplier evidence signals", description: "Review documented supplier activity", href: "/workspace/supplier-risk", group: "NAVIGATION" },
  { id: "integrations", label: "Integrations", description: "Inbound email and signed outbound webhooks", href: "/workspace/integrations", group: "NAVIGATION" },
  { id: "settings", label: "Workspace settings", description: "Organization and member settings", href: "/workspace/settings", group: "NAVIGATION" },
  { id: "network", label: "Trade network roadmap", description: "Planned network capabilities and prerequisites", href: "/network", group: "NAVIGATION" }
];

export default function CommandPalette() {
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<PaletteItem[]>([]);
  const [searchError, setSearchError] = useState("");
  const [partial, setPartial] = useState(false);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const inWorkspace = pathname === "/dashboard"
    || pathname.startsWith("/workspace/")
    || pathname.startsWith("/workspace/review/");

  const commandResults = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    if (!term) return COMMANDS;
    return COMMANDS.filter((item) =>
      (item.label + " " + item.description).toLocaleLowerCase().includes(term)
    );
  }, [query]);

  const items = useMemo(
    () => [...commandResults, ...searchResults],
    [commandResults, searchResults]
  );

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if (!inWorkspace) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setQuery("");
        setSearchResults([]);
        setSearchError("");
        setPartial(false);
        setLoading(false);
        setActiveIndex(0);
        setOpen(true);
      } else if (event.key === "Escape" && open) {
        setOpen(false);
      }
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [inWorkspace, open]);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open || query.trim().length < 2) return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setSearchError("");
      try {
        const response = await fetch(
          "/api/workspace/search?q=" + encodeURIComponent(query.trim()),
          {
            method: "GET",
            cache: "no-store",
            credentials: "same-origin",
            signal: controller.signal
          }
        );
        const payload = await response.json() as SearchPayload;
        if (!response.ok) throw new Error(payload.error || "Workspace search failed.");
        setSearchResults((payload.results ?? []).map((item) => ({
          id: item.id,
          label: item.label,
          description: item.description,
          href: item.href,
          group: item.kind === "shipment" ? "SHIPMENT" : "DOCUMENT"
        })));
        setPartial(Boolean(payload.partial));
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
        setSearchResults([]);
        setSearchError(error instanceof Error ? error.message : "Workspace search failed.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  useEffect(() => {
    if (activeIndex >= items.length) setActiveIndex(Math.max(0, items.length - 1));
  }, [activeIndex, items.length]);

  function resetAndOpen() {
    setQuery("");
    setSearchResults([]);
    setSearchError("");
    setPartial(false);
    setLoading(false);
    setActiveIndex(0);
    setOpen(true);
  }

  function openItem(item: PaletteItem) {
    setOpen(false);
    router.push(item.href);
  }

  if (!inWorkspace) return null;

  return (
    <>
      <button
        type="button"
        className={styles.trigger}
        onClick={resetAndOpen}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Open Kyrqen command palette"
      >
        <span>Quick jump</span>
        <kbd>⌘K / Ctrl K</kbd>
      </button>

      {open ? (
        <div
          className={styles.overlay}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <section
            className={styles.dialog}
            role="dialog"
            aria-modal="true"
            aria-label="Kyrqen command palette"
            onKeyDown={(event) => {
              if (event.key === "Tab") {
                const focusable = event.currentTarget.querySelectorAll<HTMLElement>(
                  'input:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
                );
                if (!focusable.length) return;
                const first = focusable[0];
                const last = focusable[focusable.length - 1];
                if (event.shiftKey && document.activeElement === first) {
                  event.preventDefault();
                  last.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                  event.preventDefault();
                  first.focus();
                }
              }
            }}
          >
            <div className={styles.searchRow}>
              <span className={styles.searchMark} aria-hidden="true">⌕</span>
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => {
                  const value = event.target.value;
                  setQuery(value);
                  setActiveIndex(0);
                  if (value.trim().length < 2) {
                    setSearchResults([]);
                    setSearchError("");
                    setPartial(false);
                    setLoading(false);
                  } else {
                    setSearchResults([]);
                    setSearchError("");
                    setPartial(false);
                  }
                }}
                onKeyDown={(event) => {
                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    setActiveIndex((current) => Math.min(current + 1, Math.max(0, items.length - 1)));
                  } else if (event.key === "ArrowUp") {
                    event.preventDefault();
                    setActiveIndex((current) => Math.max(0, current - 1));
                  } else if (event.key === "Enter" && items[activeIndex]) {
                    event.preventDefault();
                    openItem(items[activeIndex]);
                  } else if (event.key === "Escape") {
                    event.preventDefault();
                    setOpen(false);
                  }
                }}
                placeholder="Search B/L, container, booking, shipper or action…"
                aria-label="Search workspace records and actions"
                autoComplete="off"
                spellCheck={false}
              />
              <kbd className={styles.escapeKey}>ESC</kbd>
            </div>

            <div className={styles.resultMeta}>
              <span>{query.trim().length >= 2 ? "WORKSPACE SEARCH" : "QUICK ACTIONS"}</span>
              <span>↑ ↓ MOVE · ENTER OPEN</span>
            </div>

            <div className={styles.results} role="listbox" aria-label="Command results">
              {items.map((item, index) => (
                <button
                  type="button"
                  role="option"
                  aria-selected={index === activeIndex}
                  className={index === activeIndex ? styles.activeResult : styles.result}
                  key={item.id}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => openItem(item)}
                >
                  <span className={styles.resultText}>
                    <strong>{item.label}</strong>
                    <small>{item.description}</small>
                  </span>
                  <kbd>{item.group}</kbd>
                </button>
              ))}
              {!items.length && !loading && !searchError ? (
                <div className={styles.empty}>No matching workspace records or actions.</div>
              ) : null}
              {loading ? <div className={styles.empty}>Searching organization records…</div> : null}
              {searchError ? <div className={styles.error} role="alert">{searchError}</div> : null}
              {partial ? <div className={styles.partial}>Some workspace metadata could not be searched. Other results are shown.</div> : null}
            </div>

            <div className={styles.footer}>
              <span>Search is restricted to your workspace memberships.</span>
              <button type="button" onClick={() => setOpen(false)}>Close</button>
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}
