import {
  adjacentRevisionPairs,
  diffDocumentRevision,
  type RevisionDocument
} from "@/lib/compliance/documentRevisionDiff";

type Props = {
  documents: RevisionDocument[];
};

function formatTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Timestamp unavailable";
  return date.toLocaleString("en-GB", {
    timeZone: "Asia/Kuala_Lumpur",
    dateStyle: "medium",
    timeStyle: "short"
  }) + " MYT";
}

export default function DocumentRevisionDiffPanel({ documents }: Props) {
  const pairs = adjacentRevisionPairs(documents);
  if (!pairs.length) return null;

  return (
    <section className="panel record-revision-panel" aria-labelledby="record-revisions-title">
      <div className="panel-header">
        <h2 id="record-revisions-title">Document revision comparison</h2>
        <span>{pairs.length} ADJACENT PAIR{pairs.length === 1 ? "" : "S"}</span>
      </div>
      <p className="record-revision-note">
        Kyrqen compares extracted fields and line items from consecutive uploads of the same document type.
        These are candidate revisions, not proof that the files are formal numbered revisions. Confirm every change against the original PDFs.
      </p>
      <div className="record-revision-pairs">
        {pairs.map(({ before, after }) => {
          const changes = diffDocumentRevision(before, after);
          return (
            <article key={before.id + ":" + after.id} className="record-revision-pair">
              <div className="record-revision-heading">
                <div>
                  <span>{before.documentType.replaceAll("_", " ").toUpperCase()} · PRIOR FILE</span>
                  <strong>{before.fileName}</strong>
                  <small>{formatTimestamp(before.createdAt)}</small>
                </div>
                <span className="record-revision-arrow" aria-hidden="true">→</span>
                <div>
                  <span>LATEST FILE</span>
                  <strong>{after.fileName}</strong>
                  <small>{formatTimestamp(after.createdAt)}</small>
                </div>
              </div>
              <div className="record-revision-summary">
                <strong>{changes.length} extracted change{changes.length === 1 ? "" : "s"}</strong>
                <span>SHA-256 {before.sha256.slice(0, 12)}… → {after.sha256.slice(0, 12)}…</span>
              </div>
              {changes.length ? (
                <div className="record-revision-change-list">
                  {changes.map((change) => (
                    <article key={change.key}>
                      <div className="record-revision-change-title">
                        <strong>{change.kind === "line_item"
                          ? "Line " + change.lineNumber + " · " + (change.lineDescription || change.label)
                          : change.label}</strong>
                        {change.kind === "line_item" && !change.key.endsWith(".added") && !change.key.endsWith(".removed")
                          ? <small>{change.label}</small>
                          : null}
                      </div>
                      <div className="record-revision-values">
                        <div><span>BEFORE</span><strong>{change.beforeValue}</strong></div>
                        <span className="record-revision-value-arrow" aria-hidden="true">→</span>
                        <div><span>AFTER</span><strong>{change.afterValue}</strong></div>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="record-revision-empty">No differences were found in the extracted fields or line items. PDF visual appearance may still differ.</p>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
