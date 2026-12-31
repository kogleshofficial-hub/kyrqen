"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOutAction } from "@/app/actions";
import OperationsCopilot, { type OperationsCopilotContext } from "@/components/OperationsCopilot";

type WorkspaceSearchPayload = {
  results?: Array<{ id: string; label: string; description: string; href: string; kind: "shipment" | "document" }>;
  error?: string;
  partial?: boolean;
};

const destinations = [
  { label: "Dashboard", href: "/dashboard", description: "Upload documents and view active packets" },
  { label: "Needs Review", href: "/workspace/queue", description: "Pending source documents" },
  { label: "Approved Archive", href: "/workspace/vault", description: "Approved records and audit activity" },
  { label: "Suppliers & Rules", href: "/workspace/suppliers", description: "Supplier activity, risk rules and financial protection" },
  { label: "Supplier signals", href: "/workspace/supplier-risk", description: "Source-derived supplier signals" },
  { label: "Financial protection", href: "/workspace/protection", description: "Trade-risk and free-time controls" },
  { label: "Invoice audit", href: "/workspace/invoice-audit", description: "Recorded quote and vendor charge comparisons" },
  { label: "Integrations & Webhooks", href: "/workspace/integrations", description: "Connected intake and webhook settings" },
  { label: "Settings", href: "/workspace/settings", description: "Organization access overview" },
  { label: "Security", href: "/security", description: "Platform safeguards" },
  { label: "Intake inbox", href: "/workspace/inbox", description: "Inbound packet notices" },
  { label: "Pricing & packet plans", href: "/pricing", description: "Compare packet tiers and estimate monthly cost" }
];

const coreLinks = [
  destinations[0],
  destinations[1],
  destinations[2]
];

const supplierLinks = [
  destinations[3],
  destinations[4],
  destinations[5],
  destinations[6]
];

function isActive(pathname: string, href: string) {
  return pathname === href || (href !== "/dashboard" && href !== "/security" && href !== "/pricing" && pathname.startsWith(href + "/"));
}

export default function WorkspaceNavigation() {
  const pathname = usePathname();
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [remoteResults, setRemoteResults] = useState<Array<{ id: string; label: string; description: string; href: string; group: string }>>([]);
  const [searchError, setSearchError] = useState("");
  const [partial, setPartial] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [context, setContext] = useState<OperationsCopilotContext | null>(null);
  const [contextError, setContextError] = useState("");
  const [contextLoading, setContextLoading] = useState(false);

  const isWorkspace = pathname === "/dashboard" || pathname.startsWith("/workspace");

  useEffect(() => {
    if (!isWorkspace) return;
    const controller = new AbortController();
    setContextLoading(true);
    fetch("/api/workspace/copilot-context", {
      method: "GET",
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal
    })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Workspace context could not be loaded.");
        setContext(payload as OperationsCopilotContext);
        setContextError("");
      })
      .catch((error) => {
        if (error instanceof Error && error.name === "AbortError") return;
        setContextError(error instanceof Error ? error.message : "Workspace context could not be loaded.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setContextLoading(false);
      });
    return () => controller.abort();
  }, [isWorkspace, pathname, copilotOpen]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchQuery("");
        setRemoteResults([]);
        setSearchError("");
        setPartial(false);
        setSearchLoading(false);
        setSearchOpen(true);
      }
      if (event.key === "Escape") {
        setSearchOpen(false);
        setSearchLoading(false);
        setMobileOpen(false);
        setCopilotOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    if (!searchOpen || searchQuery.trim().length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearchLoading(true);
      setSearchError("");
      try {
        const response = await fetch("/api/workspace/search?q=" + encodeURIComponent(searchQuery.trim()), {
          method: "GET",
          cache: "no-store",
          credentials: "same-origin",
          signal: controller.signal
        });
        const payload = await response.json() as WorkspaceSearchPayload;
        if (!response.ok) throw new Error(payload.error || "Workspace search failed.");
        setRemoteResults((payload.results ?? []).map((item) => ({
          id: item.id,
          label: item.label,
          description: item.description,
          href: item.href,
          group: item.kind === "shipment" ? "SHIPMENT" : "DOCUMENT"
        })));
        setPartial(Boolean(payload.partial));
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
        setRemoteResults([]);
        setSearchError(error instanceof Error ? error.message : "Workspace search failed.");
      } finally {
        if (!controller.signal.aborted) setSearchLoading(false);
      }
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchOpen, searchQuery]);

  const visibleDestinations = useMemo(() => {
    const available = isWorkspace ? destinations : destinations.filter((item) => item.href === "/pricing" || item.href === "/security");
    const needle = searchQuery.trim().toLowerCase();
    const pages = needle
      ? available.filter((item) => (item.label + " " + item.description).toLowerCase().includes(needle))
      : available;
    return [
      ...pages.map((item) => ({ ...item, key: "page-" + item.href, group: "PAGE" })),
      ...remoteResults.map((item) => ({ ...item, key: item.id }))
    ];
  }, [searchQuery, isWorkspace, remoteResults]);

  const pageLabel = destinations.find((item) => isActive(pathname, item.href) && item.href !== "/workspace/suppliers")?.label
    ?? (pathname.startsWith("/workspace/shipments/") || pathname.startsWith("/workspace/review/") ? "Packet review" : "Dashboard");
  const workspaceName = context?.workspaceName || "AERO";
  const pendingCount = context?.pendingCount ?? 0;

  function openSearch() {
    setSearchQuery("");
    setRemoteResults([]);
    setSearchError("");
    setPartial(false);
    setSearchLoading(false);
    setSearchOpen(true);
    setMobileOpen(false);
  }

  return (
    <>
      {isWorkspace ? (
        <>
          <aside className={"workspace-sidebar" + (mobileOpen ? " is-open" : "")} aria-label="Workspace navigation">
            <Link className="brand sidebar-brand" href="/dashboard" onClick={() => setMobileOpen(false)}>
              <span className="brand-mark" aria-hidden="true"><i /><i /><i /></span><span>Kyrqen</span>
            </Link>
            <div className="workspace-switcher workspace-switcher-active">
              <span className="workspace-avatar">{workspaceName.slice(0, 1).toUpperCase()}</span>
              <span><strong>{workspaceName}</strong><small>Current workspace</small></span>
              <span className="switcher-chevron" aria-hidden="true">⌄</span>
            </div>

            <p className="sidebar-label">CORE WORKFLOW</p>
            <nav className="sidebar-links" aria-label="Core workflow">
              {coreLinks.map((item) => (
                <Link
                  className={isActive(pathname, item.href) ? "sidebar-link is-active" : "sidebar-link"}
                  href={item.href}
                  key={item.href}
                  onClick={() => setMobileOpen(false)}
                  aria-current={pathname === item.href ? "page" : undefined}
                >
                  <span className="sidebar-link-dot" aria-hidden="true" />
                  <span>{item.label}</span>
                  {item.href === "/workspace/queue" && pendingCount > 0 ? <strong className="sidebar-live-count">{pendingCount}</strong> : null}
                </Link>
              ))}
            </nav>

            <p className="sidebar-label">WORKSPACE</p>
            <nav className="sidebar-links" aria-label="Workspace tools">
              <Link
                className={supplierLinks.some((item) => isActive(pathname, item.href)) ? "sidebar-link is-active" : "sidebar-link"}
                href="/workspace/suppliers"
                onClick={() => setMobileOpen(false)}
              ><span className="sidebar-link-dot" aria-hidden="true" /><span>Suppliers &amp; Rules</span></Link>
              <div className="sidebar-sublinks">
                {supplierLinks.slice(1).map((item) => (
                  <Link className={isActive(pathname, item.href) ? "sidebar-sublink is-active" : "sidebar-sublink"} href={item.href} key={item.href} onClick={() => setMobileOpen(false)}>{item.label}</Link>
                ))}
              </div>
              <Link className={isActive(pathname, "/workspace/integrations") ? "sidebar-link is-active" : "sidebar-link"} href="/workspace/integrations" onClick={() => setMobileOpen(false)}>
                <span className="sidebar-link-dot" aria-hidden="true" /><span>Integrations &amp; Webhooks</span>
              </Link>
              <Link className={isActive(pathname, "/workspace/settings") || pathname === "/security" ? "sidebar-link is-active" : "sidebar-link"} href="/workspace/settings" onClick={() => setMobileOpen(false)}>
                <span className="sidebar-link-dot" aria-hidden="true" /><span>Settings &amp; Security</span>
              </Link>
              <Link className="sidebar-sublink" href="/security" onClick={() => setMobileOpen(false)}>Security overview ↗</Link>
              <Link className="sidebar-sublink" href="/workspace/inbox" onClick={() => setMobileOpen(false)}>Inbound activity</Link>
            </nav>

            <div className="sidebar-bottom">
              <button className="quick-search-button" type="button" onClick={openSearch}><span>Search workspace</span><kbd>Ctrl K</kbd></button>
              <span className="sidebar-version">Kyrqen · Freight operations</span>
            </div>
          </aside>
          {mobileOpen ? <button className="mobile-nav-backdrop" type="button" aria-label="Close navigation" onClick={() => setMobileOpen(false)} /> : null}

          <header className="workspace-utility-bar">
            <div className="workspace-utility-left">
              <button className="mobile-menu-button" type="button" aria-label="Open workspace navigation" onClick={() => setMobileOpen(true)}>☰</button>
              <span className="workspace-current-pill">{workspaceName}</span>
              <span className="workspace-breadcrumb">Workspace <span>/</span> <strong>{pageLabel}</strong></span>
            </div>
            <div className="workspace-utility-right">
              <Link className="workspace-plan-pill" href="/pricing">GLOBAL BETA · 25 PACKETS/MO</Link>
              <span className="workspace-user-email" title={context?.userEmail || "Signed-in account"}>{contextLoading ? "Loading account…" : context?.userEmail || "Signed-in account"}</span>
              <form action={signOutAction}><button className="workspace-signout-button" type="submit">Sign out</button></form>
              <button className="workspace-copilot-toggle" type="button" onClick={() => setCopilotOpen(true)}>✦ <span>Ask Kyrqen Copilot</span></button>
            </div>
          </header>

          <button className="copilot-floating-button" type="button" onClick={() => setCopilotOpen(true)} aria-label="Ask Kyrqen Copilot">✦ <span>Ask Copilot</span></button>
          <OperationsCopilot open={copilotOpen} onClose={() => setCopilotOpen(false)} context={context} contextError={contextError || (contextLoading ? "Loading workspace snapshot…" : "Open this drawer from an authenticated workspace.")} />
        </>
      ) : null}

      {searchOpen ? (
        <div className="command-overlay" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            setSearchOpen(false);
            setSearchLoading(false);
          }
        }}>
          <section className="command-dialog" role="dialog" aria-modal="true" aria-labelledby="command-title">
            <div className="command-heading"><h2 id="command-title">Go to</h2><button type="button" aria-label="Close quick search" onClick={() => { setSearchOpen(false); setSearchLoading(false); }}>Esc</button></div>
            <input autoFocus value={searchQuery} onChange={(event) => {
              const value = event.target.value;
              setSearchQuery(value);
              setRemoteResults([]);
              setSearchError("");
              setPartial(false);
              setSearchLoading(false);
            }} placeholder="Search B/L, container, booking, shipper or filename…" aria-label="Search workspace records and pages" />
            <nav className="command-results" aria-label="Search results">
              {visibleDestinations.map((item) => <Link href={item.href} key={item.key} onClick={() => { setSearchOpen(false); setSearchLoading(false); }}><span><strong>{item.label}</strong><small>{item.description}</small></span><kbd>{item.group}</kbd></Link>)}
              {!visibleDestinations.length && !searchLoading && !searchError ? <p>No matching pages or shipment records.</p> : null}
              {searchLoading ? <p role="status">Searching your workspace…</p> : null}
              {searchError ? <p role="alert">{searchError}</p> : null}
              {partial ? <p>Some container or workspace metadata could not be searched. Other results are shown.</p> : null}
            </nav>
            <p className="command-hint">Press Ctrl K or Cmd K to search pages and workspace records. Results respect your workspace access.</p>
          </section>
        </div>
      ) : null}
    </>
  );
}
