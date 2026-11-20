"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type DraftValue = string | number | string[] | null;
type ExtractionDraft = Record<string, DraftValue>;

type Props = {
  documentId: string;
  extraction: Record<string, unknown> | null;
  reviewStatus: string;
  shipmentId: string | null;
};

const TEXT_FIELDS = [
  ["shipment_reference", "Shipment reference"],
  ["bill_of_lading_number", "Master Bill of Lading"],
  ["house_bill_of_lading_number", "House Bill of Lading"],
  ["booking_reference", "Booking reference"],
  ["tracking_number", "Carrier tracking / waybill"],
  ["carrier", "Carrier"],
  ["scac", "SCAC"],
  ["vessel_or_flight_number", "Vessel / voyage / flight"],
  ["shipper", "Shipper / exporter"],
  ["consignee", "Consignee / importer"],
  ["notify_party", "Notify party"],
  ["origin_port", "Origin port"],
  ["origin_unlocode", "Origin UN/LOCODE"],
  ["destination_port", "Destination port"],
  ["destination_unlocode", "Destination UN/LOCODE"],
  ["weight_unit", "Gross-weight unit"],
  ["net_weight_unit", "Net-weight unit"],
  ["package_unit", "Package unit"],
  ["incoterms", "Incoterm code"],
  ["declared_currency", "Declared currency"],
  ["trade_terms", "Printed trade terms"]
] as const;

const NUMBER_FIELDS = [
  ["gross_weight", "Gross weight"],
  ["net_weight", "Net weight"],
  ["package_count", "Package count"],
  ["measurement_cbm", "Measurement (CBM)"],
  ["declared_value", "Declared value"]
] as const;

const MULTILINE_FIELDS = [
  ["container_numbers", "Container numbers (comma-separated)"],
  ["hs_codes", "HS codes (comma-separated)"],
  ["cargo_description", "Cargo description"]
] as const;

type FieldKey =
  | typeof TEXT_FIELDS[number][0]
  | typeof NUMBER_FIELDS[number][0]
  | typeof MULTILINE_FIELDS[number][0]
  | "document_type"
  | "freight_payment_terms";

function valueText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.map(String).join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export function DocumentCorrectionForm({
  documentId,
  extraction,
  reviewStatus,
  shipmentId
}: Props) {
  const router = useRouter();
  const initial = useMemo(() => {
    const source = extraction ?? {};
    const values: Record<FieldKey, string> = {
      document_type: valueText(source.document_type || "unknown"),
      freight_payment_terms: valueText(source.freight_payment_terms),
      shipment_reference: valueText(source.shipment_reference),
      bill_of_lading_number: valueText(source.bill_of_lading_number),
      house_bill_of_lading_number: valueText(source.house_bill_of_lading_number),
      booking_reference: valueText(source.booking_reference),
      tracking_number: valueText(source.tracking_number),
      carrier: valueText(source.carrier),
      scac: valueText(source.scac),
      vessel_or_flight_number: valueText(source.vessel_or_flight_number),
      shipper: valueText(source.shipper),
      consignee: valueText(source.consignee),
      notify_party: valueText(source.notify_party),
      origin_port: valueText(source.origin_port),
      origin_unlocode: valueText(source.origin_unlocode),
      destination_port: valueText(source.destination_port),
      destination_unlocode: valueText(source.destination_unlocode),
      weight_unit: valueText(source.weight_unit),
      net_weight_unit: valueText(source.net_weight_unit),
      package_unit: valueText(source.package_unit),
      incoterms: valueText(source.incoterms),
      declared_currency: valueText(source.declared_currency),
      trade_terms: valueText(source.trade_terms),
      gross_weight: valueText(source.gross_weight),
      net_weight: valueText(source.net_weight),
      package_count: valueText(source.package_count),
      measurement_cbm: valueText(source.measurement_cbm),
      declared_value: valueText(source.declared_value),
      container_numbers: valueText(source.container_numbers),
      hs_codes: valueText(source.hs_codes),
      cargo_description: valueText(source.cargo_description)
    };
    return values;
  }, [extraction]);

  const [values, setValues] = useState<Record<FieldKey, string>>(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  function update(key: FieldKey, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    setBusy(true);
    setMessage(null);
    setIsError(false);

    try {
      const response = await fetch("/api/documents/" + documentId + "/correction", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-kyrqen-request": "1"
        },
        body: JSON.stringify(values)
      });

      const payload = await response.json() as {
        success?: boolean;
        error?: string;
        missing_fields?: string[];
        invalid_container_numbers?: string[];
      };

      if (!response.ok || !payload.success) {
        const extra = payload.invalid_container_numbers?.length
          ? " Invalid container identifiers: " + payload.invalid_container_numbers.join(", ")
          : "";
        throw new Error((payload.error ?? "The draft could not be saved.") + extra);
      }

      setMessage(
        payload.missing_fields?.length
          ? "Draft saved. Still missing: " + payload.missing_fields.join(", ") + "."
          : "Draft saved and validation passed. It is still awaiting authorized approval."
      );
      router.refresh();
    } catch (error) {
      setIsError(true);
      setMessage(error instanceof Error ? error.message : "The draft could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  if (reviewStatus !== "pending" || shipmentId) {
    return (
      <p className="mt-4 text-xs leading-5 text-slate-500">
        This document is no longer an editable pending draft.
      </p>
    );
  }

  const inputClass = "mt-1 min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-slate-700 focus:ring-2 focus:ring-slate-200";
  const labelClass = "block text-xs font-semibold text-slate-700";

  return (
    <form onSubmit={save} className="mt-5 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="text-sm font-semibold text-slate-950">Correct extraction draft</h4>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-500">
            Edit values against the source PDF. Saving does not approve or create a shipment.
            Changed fields are marked as operator-entered and must be checked before approval.
          </p>
        </div>
        <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-amber-800">Pending review</span>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className={labelClass}>
          Document type
          <select
            className={inputClass}
            value={values.document_type}
            onChange={(event) => update("document_type", event.target.value)}
          >
            <option value="bill_of_lading">Bill of Lading</option>
            <option value="commercial_invoice">Commercial Invoice</option>
            <option value="packing_list">Packing List</option>
            <option value="customs_declaration">Customs Declaration</option>
            <option value="other">Other</option>
            <option value="unknown">Unknown</option>
          </select>
        </label>

        {TEXT_FIELDS.map(([key, label]) => (
          <label className={labelClass} key={key}>
            {label}
            <input
              className={inputClass}
              value={values[key]}
              onChange={(event) => update(key, event.target.value)}
              autoComplete="off"
            />
          </label>
        ))}

        {NUMBER_FIELDS.map(([key, label]) => (
          <label className={labelClass} key={key}>
            {label}
            <input
              className={inputClass}
              type="number"
              step="any"
              value={values[key]}
              onChange={(event) => update(key, event.target.value)}
            />
          </label>
        ))}

        <label className={labelClass}>
          Freight payment terms
          <select
            className={inputClass}
            value={values.freight_payment_terms}
            onChange={(event) => update("freight_payment_terms", event.target.value)}
          >
            <option value="">Not stated</option>
            <option value="prepaid">Prepaid</option>
            <option value="collect">Collect</option>
            <option value="third_party">Third party</option>
          </select>
        </label>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {MULTILINE_FIELDS.map(([key, label]) => (
          <label className={labelClass} key={key}>
            {label}
            <textarea
              className="mt-1 min-h-20 w-full resize-y rounded-md border border-slate-300 bg-white p-3 text-sm text-slate-900 outline-none transition focus:border-slate-700 focus:ring-2 focus:ring-slate-200"
              value={values[key]}
              onChange={(event) => update(key, event.target.value)}
              rows={3}
            />
          </label>
        ))}
      </div>

      <div className="mt-4 flex flex-col gap-3 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-xl text-[11px] leading-5 text-slate-500">
          Container check digits, numeric values and document-specific required fields are validated again when saved.
        </p>
        <button
          type="submit"
          disabled={busy}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-slate-950 px-4 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-wait disabled:opacity-60"
        >
          {busy ? "Saving draft…" : "Save corrected draft"}
        </button>
      </div>

      {message ? (
        <p className={"mt-3 rounded-lg p-3 text-xs leading-5 " + (
          isError
            ? "border border-red-200 bg-red-50 text-red-900"
            : "border border-emerald-200 bg-emerald-50 text-emerald-900"
        )} role={isError ? "alert" : "status"}>
          {message}
        </p>
      ) : null}
    </form>
  );
}
