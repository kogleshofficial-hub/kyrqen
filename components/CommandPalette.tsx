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
  { id: "dashboard", label: "Operations overview", description: "Workspace metrics and recent records", href: "/dashboard", group: "NAVIGATION" },
  { id: "queue", label: "Triage queue", description: "Review pending source documents", href: "/workspace/queue", group: "NAVIGATION" },
  { id: "protection", label: "Financial protection", description: "Free-time watches, tariff research and risk review", href: "/workspace/protection", group: "NAVIGATION" },
  { id: "integrations", label: "Integrations", description: "Inbound email and signed outbound webhooks", href: "/workspace/integrations", group: "NAVIGATION" },
  { id: "intake", label: "Upload a document", description: "Open the document intake panel", href: "/dashboard#document-intake", group: "ACTION" }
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

  const inWorkspace = pathname === "/dashboard" || pathname.startsWith("/workspace/");

  const commandResults = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return COMMANDS;
    return COMMANDS.filter((item) =>
      (item.label + " " + item.description).toLowerCase().includes(term)
    );
  }, [query]);

  const items = useMemo(() => [...commandResults, ...searchResults], [commandResults, searchResults]);

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setQuery("");
        setSearchResults([]);
        setSearchError("");
        setPartial(false);
        setActiveIndex(0);
        setOpen(true);
      } else if (event.key === "Escape") {
        setOpen(false);
      }
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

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
        const response = await fetch("/api/workspace/search?q=" + encodeURIComponent(query.trim()), {
          method: "GET",
          cache: "no-store",
          credentials: "same-origin",
          signal: controller.signal
        });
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

  function openItem(item: PaletteItem) {
    setOpen(false);
    router.push(item.href);
  }

  if (!inWorkspace) return null;

  return (
    <>
      <button type="button" className={styles.trigger} onClick={() => {
        setQuery("");
        setSearchResults([]);
        setSearchError("");
        setPartial(false);
        setLoading(false);
        setActiveIndex(0);
        setOpen(true);
      }} aria-haspopup="dialog" aria-expanded={open}>
        <span>Quick jump</span>
        <kbd>⌘K / Ctrl K</kbd>
      </button>

      {open ? (
        <div className={styles.overlay} onMouseDown={(event) => {
          if (event.target === event.currentTarget) setOpen(false);
        }}>
          <section className={styles.dialog} role="dialog" aria-modal="true" aria-label="Kyrqen command palette">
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
              {partial ? <div className={styles.partial}>Some container metadata could not be searched. Other workspace results are shown.</div> : null}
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
