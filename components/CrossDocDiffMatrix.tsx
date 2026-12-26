import { validateISO6346ContainerNumber } from "@/lib/compliance/iso6346";
import type { InteractiveSourceDocument } from "@/components/InteractiveSourceXray";

type Props = {
  documents: InteractiveSourceDocument[];
  originCode: string;
  destinationCode: string;
  routeMode: "sea" | "air";
};

type Tone = "match" | "warning" | "partial" | "muted";

function getField(document: InteractiveSourceDocument, label: string): string | null {
  return document.fields.find((field) => field.label === label)?.value ?? null;
}

function parseWeight(value: string): number | null {
  const numeric = Number(value.replace(/[^0-9.]/g, ""));
  return Number.isFinite(numeric) ? numeric : null;
}

export default function CrossDocDiffMatrix({ documents, originCode, destinationCode, routeMode }: Props) {
  const containerValues = documents.map((document) => getField(document, "CONTAINER"));
  const grossWeights = documents.map((document) => getField(document, "GROSS WEIGHT"));
  const packageCounts = documents.map((document) => getField(document, "PACKAGES"));
  const availableWeights = grossWeights
    .map((value) => value ? parseWeight(value) : null)
    .filter((value): value is number => value !== null);
  const weightDelta = availableWeights.length > 1
    ? Math.max(...availableWeights) - Math.min(...availableWeights)
    : null;
  const weightVariance = weightDelta !== null && weightDelta > 0;
  const baseWeight = availableWeights.length > 1 ? Math.min(...availableWeights) : null;
  const variancePercent = weightVariance && baseWeight ? (weightDelta / baseWeight) * 100 : 0;

  const visibleContainerValues = containerValues.filter((value): value is string => Boolean(value));
  const containerMismatch = visibleContainerValues.some((value) => !validateISO6346ContainerNumber(value).valid);
  const containerHasMultiple = visibleContainerValues.length > 1;
  const containerMatch = containerHasMultiple && visibleContainerValues.every((value) => value === visibleContainerValues[0]);

  const rows: Array<{ label: string; values: Array<string | null>; tone: Tone; note: string }> = [
    {
      label: "Container ID",
      values: containerValues,
      tone: containerMismatch ? "warning" : containerMatch ? "match" : "partial",
      note: containerMismatch
        ? "A displayed container check digit does not match the ISO 6346 calculation."
        : "Only identifiers shown in these sample excerpts are compared."
    },
    {
      label: "Gross weight",
      values: grossWeights,
      tone: weightVariance ? "warning" : availableWeights.length > 1 ? "match" : "partial",
      note: weightVariance
        ? `Δ +${weightDelta?.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} KG / ${variancePercent.toFixed(2)}% between the displayed values.`
        : availableWeights.length > 1
          ? "Displayed weights match."
          : "Only one source value is present in the displayed excerpts."
    },
    {
      label: "Package count",
      values: packageCounts,
      tone: packageCounts.filter(Boolean).length > 1 &&
        packageCounts.filter(Boolean).every((value) => value === packageCounts.filter(Boolean)[0])
        ? "match"
        : "partial",
      note: "No value is inferred when a package count is absent from an excerpt."
    },
    {
      label: "Port of loading",
      values: documents.map(() => null),
      tone: "muted",
      note: "Not present in the displayed source lines; route metadata is shown separately."
    },
    {
      label: "Port of discharge",
      values: documents.map(() => null),
      tone: "muted",
      note: "Not present in the displayed source lines; route metadata is shown separately."
    }
  ];

  return (
    <section className="cross-doc-matrix" aria-label="Cross-document comparison matrix">
      <div className="matrix-heading">
        <div>
          <span>03 / CROSS-DOCUMENT RECONCILIATION</span>
          <strong>One view. Every visible source value.</strong>
        </div>
        <span className="matrix-sample-pill">FICTIONAL SAMPLE DATA</span>
      </div>
      <div className="matrix-table-wrap" role="region" aria-label="Scrollable cross-document comparison" tabIndex={0}>
        <table className="matrix-table">
          <thead>
            <tr>
              <th scope="col">FIELD</th>
              {documents.map((document) => (
                <th scope="col" key={document.code}>
                  <span className="telemetry">{document.code}</span>
                  <small>{document.name}</small>
                </th>
              ))}
              <th scope="col">SIGNAL</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr className={"matrix-row is-" + row.tone} key={row.label}>
                <th scope="row">{row.label}</th>
                {row.values.map((value, index) => {
                  const checkedContainer = row.label === "Container ID" && value
                    ? validateISO6346ContainerNumber(value)
                    : null;
                  return (
                    <td key={documents[index].code}>
                      {value ? (
                        <>
                          <strong className="telemetry">{value}</strong>
                          {checkedContainer ? (
                            <small className={checkedContainer.valid ? "matrix-value-valid" : "matrix-value-invalid"}>
                              {checkedContainer.valid ? "CHECK DIGIT MATCH" : "CHECK DIGIT INVALID · EXPECTED " + checkedContainer.calculatedCheckDigit}
                            </small>
                          ) : null}
                        </>
                      ) : <span className="matrix-not-present">NOT SHOWN</span>}
                    </td>
                  );
                })}
                <td>
                  <span className={"matrix-signal is-" + row.tone}>
                    {row.tone === "warning" ? "⚠ REVIEW" : row.tone === "match" ? "✓ MATCH" : row.tone === "partial" ? "PARTIAL" : "NOT SHOWN"}
                  </span>
                  <small className="matrix-row-note">{row.note}</small>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="matrix-route-note">
        <span>PACKET ROUTE METADATA</span>
        <strong className="telemetry">{originCode} → {destinationCode}</strong>
        <small>{routeMode === "sea" ? "Maritime route" : "Air route"} · metadata only, not a document-level match.</small>
      </div>
      <p className="matrix-disclaimer">
        “Not shown” means the field is absent from this fictional excerpt, not that the underlying document is empty.
        This matrix does not infer missing values or establish customs clearance.
      </p>
    </section>
  );
}
