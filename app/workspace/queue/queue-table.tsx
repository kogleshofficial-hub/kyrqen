"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export type QueueRow = {
  id: string;
  fileName: string;
  documentType: string;
  reference: string;
  route: string;
  containers: number;
  packet: string;
  flags: string[];
  confidence: string;
  searchText: string;
  uploadedAt: string;
  status: string;
  href: string;
};

function statusLabel(status: string): string {
  return status.replaceAll("_", " ");
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  });
}

export function QueueTable({ rows }: { rows: QueueRow[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const filteredRows = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return rows;
    return rows.filter((row) =>
      [row.fileName, row.documentType, row.reference, row.route, row.packet, row.status, row.searchText, ...row.flags]
        .join(" ")
        .toLowerCase()
        .includes(term)
    );
  }, [rows, query]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target;
      if (target instanceof HTMLElement && (
        target.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(target.tagName)
      )) return;

      if (event.key.toLowerCase() === "j") {
        event.preventDefault();
        setActiveIndex((current) => Math.max(0, Math.min(current + 1, filteredRows.length - 1)));
      } else if (event.key.toLowerCase() === "k") {
        event.preventDefault();
        setActiveIndex((current) => Math.max(current - 1, 0));
      } else if (event.key === "Enter" && filteredRows[Math.min(activeIndex, Math.max(0, filteredRows.length - 1))]) {
        event.preventDefault();
        router.push(filteredRows[Math.min(activeIndex, Math.max(0, filteredRows.length - 1))].href);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeIndex, filteredRows, router]);

  if (!rows.length) {
    return (
      <div className="queue-empty">
        <strong>No documents in the queue</strong>
        <p>Upload a shipment packet to begin a source-backed review.</p>
        <Link className="button button-primary" href="/dashboard#document-intake">Upload first packet</Link>
      </div>
    );
  }

  return (
    <>
      <div className="queue-toolbar">
        <label htmlFor="queue-search">Search packets, references, routes</label>
        <input
          id="queue-search"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setActiveIndex(0); }}
          placeholder="Search by B/L, invoice, container or port…"
        />
        <span>Keyboard: J / K move · Enter open</span>
      </div>
      <div className="shipment-table-wrap queue-table-wrap">
        <table className="shipment-table queue-table">
          <thead>
            <tr>
              <th>STATUS</th>
              <th>FILE / REFERENCE</th>
              <th>ROUTE</th>
              <th>CONTAINERS</th>
              <th>PACKET</th>
              <th>VALIDATION FLAGS</th>
              <th>CONFIDENCE</th>
              <th>UPLOADED</th>
              <th>ACTION</th>
            </tr>
          </thead>
          <tbody>
            {filteredRows.length ? filteredRows.map((row, index) => (
              <tr
                key={row.id}
                className={index === Math.min(activeIndex, Math.max(0, filteredRows.length - 1)) ? "queue-row is-active" : "queue-row"}
                aria-selected={index === Math.min(activeIndex, Math.max(0, filteredRows.length - 1))}
                onMouseEnter={() => setActiveIndex(index)}
              >
                <td><span className={"status-tag status-tag-" + row.status}>{statusLabel(row.status)}</span></td>
                <td className="queue-reference-cell">
                  <strong>{row.reference}</strong>
                  <small>{row.fileName} · {row.documentType}</small>
                </td>
                <td className="queue-mono">{row.route}</td>
                <td className="queue-mono">{row.containers.toLocaleString("en-US")}</td>
                <td>{row.packet}</td>
                <td>
                  {row.flags.length ? <span className="queue-flag">{row.flags.join(" · ")}</span> : <span className="queue-clear">No recorded flags</span>}
                </td>
                <td className="queue-mono queue-muted">{row.confidence}</td>
                <td className="queue-mono">{formatDate(row.uploadedAt)}</td>
                <td><Link className="shipment-review-link" href={row.href}>Open ↗</Link></td>
              </tr>
            )) : (
              <tr><td className="table-empty" colSpan={9}>No rows match this search.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="queue-footer-note">Confidence is not scored yet in the stored extraction model. Kyrqen does not display a fabricated percentage.</div>
    </>
  );
}
