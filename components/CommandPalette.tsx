"use client";

import { useEffect, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";

export type CommandShipmentRecord = {
  id: string;
  organization_id: string;
  reference: string | null;
  tracking_number: string | null;
  carrier: string | null;
  consignee?: string | null;
  bill_of_lading_number?: string | null;
  air_waybill_number?: string | null;
  vehicle_registration?: string | null;
  container_numbers?: string[] | null;
  origin_port: string | null;
  destination_port: string | null;
  status: string;
  created_at: string;
  vessel_eta: string | null;
  demurrage_deadline: string | null;
  free_time_days: number;
};

type DocumentRecord = {
  id: string;
  file_name: string;
  document_type: string;
  extraction_review_status: string;
};

type CommandItem = {
  id: string;
  label: string;
  detail: string;
  type: "action" | "shipment" | "document";
  action?: "upload" | "export";
  shipment?: CommandShipmentRecord;
};

type Props = {
  shipments: CommandShipmentRecord[];
  documents: DocumentRecord[];
  onOpenDocument: (documentId: string) => void;
  onOpenShipment: (shipment: CommandShipmentRecord) => void;
  onUpload: () => void;
  onExportCsv: () => void;
};

function normalize(value: string | null | undefined): string {
  return (value ?? "").toLocaleLowerCase().trim();
}

export function CommandPalette({
  shipments,
  documents,
  onOpenDocument,
  onOpenShipment,
  onUpload,
  onExportCsv
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [remoteShipments, setRemoteShipments] = useState<CommandShipmentRecord[]>([]);
  const [remoteDocuments, setRemoteDocuments] = useState<DocumentRecord[]>([]);
  const [remoteError, setRemoteError] = useState<string | null>(null);

  useEffect(() => {
    function handleGlobalShortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((current) => !current);
        setQuery("");
        setActiveIndex(0);
      }
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", handleGlobalShortcut);
    return () => window.removeEventListener("keydown", handleGlobalShortcut);
  }, []);

  useEffect(() => {
    const searchTerm = query.trim();
    if (searchTerm.length < 2) return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setRemoteError(null);
      try {
        const response = await fetch("/api/command-search?q=" + encodeURIComponent(searchTerm), {
          method: "GET",
          headers: { "x-kyrqen-request": "1" },
          cache: "no-store",
          signal: controller.signal
        });
        const payload = await response.json() as {
          shipments?: CommandShipmentRecord[];
          documents?: DocumentRecord[];
          error?: string;
        };
        if (!response.ok) throw new Error(payload.error ?? "Workspace search failed.");
        setRemoteShipments(payload.shipments ?? []);
        setRemoteDocuments(payload.documents ?? []);
      } catch (cause) {
        if (cause instanceof DOMException && cause.name === "AbortError") return;
        setRemoteShipments([]);
        setRemoteDocuments([]);
        setRemoteError(cause instanceof Error ? cause.message : "Workspace search failed.");
      }
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const items = useMemo<CommandItem[]>(() => {
    const search = normalize(query);
    const actions: CommandItem[] = [
      { id: "action-upload", label: "Upload a shipping document", detail: "Open document intake", type: "action", action: "upload" },
      { id: "action-export", label: "Export shipment register as CSV", detail: "Download workspace shipment rows", type: "action", action: "export" }
    ];

    const shipmentMap = new Map<string, CommandShipmentRecord>();
    for (const shipment of shipments) shipmentMap.set(shipment.id, shipment);
    if (search.length >= 2) {
      for (const shipment of remoteShipments) shipmentMap.set(shipment.id, shipment);
    }
    const shipmentItems = [...shipmentMap.values()].map((shipment): CommandItem => ({
      id: "shipment-" + shipment.id,
      label: shipment.reference ?? shipment.tracking_number ?? shipment.bill_of_lading_number ?? "Shipment without reference",
      detail: [
        shipment.bill_of_lading_number,
        shipment.air_waybill_number,
        shipment.tracking_number,
        shipment.container_numbers?.join(" "),
        shipment.consignee,
        shipment.carrier
      ].filter(Boolean).join(" · ") || "Shipment record",
      type: "shipment",
      shipment
    }));

    const documentMap = new Map<string, DocumentRecord>();
    for (const record of documents) documentMap.set(record.id, record);
    if (search.length >= 2) {
      for (const record of remoteDocuments) documentMap.set(record.id, record);
    }
    const documentItems = [...documentMap.values()].map((record): CommandItem => ({
      id: "document-" + record.id,
      label: record.file_name,
      detail: record.document_type.replaceAll("_", " ") + " · " + record.extraction_review_status,
      type: "document"
    }));

    const allItems = actions.concat(shipmentItems, documentItems);
    if (!search) return allItems.slice(0, 12);
    return allItems.filter((item) => normalize(item.label + " " + item.detail).includes(search)).slice(0, 18);
  }, [documents, query, remoteDocuments, remoteShipments, shipments]);

  function execute(item: CommandItem | undefined) {
    if (!item) return;
    setOpen(false);
    setQuery("");
    if (item.action === "upload") {
      onUpload();
      return;
    }
    if (item.action === "export") {
      onExportCsv();
      return;
    }
    if (item.type === "document") {
      onOpenDocument(item.id.slice("document-".length));
      return;
    }
    if (item.shipment) {
      onOpenShipment(item.shipment);
      return;
    }
    const target = window.document.getElementById(item.id);
    target?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function handleModalKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((current) => Math.min(current + 1, Math.max(items.length - 1, 0)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((current) => Math.max(current - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      execute(items[activeIndex]);
    }
  }

  return (
    <>
      <button type="button" className="command-launcher" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open}>
        <span>Search operations</span><kbd>Ctrl K</kbd>
      </button>
      {open ? (
        <div className="command-overlay" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setOpen(false);
        }}>
          <div className="command-dialog" role="dialog" aria-modal="true" aria-label="Operations command palette" onKeyDown={handleModalKeyDown}>
            <div className="command-search-row">
              <span aria-hidden="true">⌕</span>
              <input
                autoFocus
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActiveIndex(0);
                  setRemoteShipments([]);
                  setRemoteDocuments([]);
                  setRemoteError(null);
                }}
                placeholder="Search B/L, CN, container, consignee or file"
                aria-label="Search operations"
              />
              <kbd>ESC</kbd>
            </div>
            <div className="command-list" role="listbox" aria-label="Commands and matching records">
              {items.length === 0 ? (
                <p className="command-empty">{remoteError ?? (query.trim().length < 2 ? "Type at least two characters to search every workspace record." : "No matching shipment or document was found.")}</p>
              ) : items.map((item, index) => (
                <button
                  type="button"
                  role="option"
                  aria-selected={index === activeIndex}
                  className={"command-result" + (index === activeIndex ? " is-active" : "")}
                  key={item.id}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => execute(item)}
                >
                  <span className="command-result-icon">{item.type === "action" ? "↗" : item.type === "shipment" ? "▤" : "▧"}</span>
                  <span className="command-result-copy"><strong>{item.label}</strong><small>{item.detail}</small></span>
                  <span className="command-result-kind">{item.type}</span>
                </button>
              ))}
            </div>
            <div className="command-footer">
              <span>↑ ↓ Move</span><span>Enter Open</span><span>Esc Close</span>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
