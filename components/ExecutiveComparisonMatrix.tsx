const comparisons = [
  {
    label: "ISO 6346 container validation",
    manual: "Dependent on operator cross-checks and reference tables.",
    generic: "Model-based extraction remains probabilistic unless deterministic checks are added.",
    kyrqen: "Deterministic check-digit calculation with a server-side approval boundary."
  },
  {
    label: "Source proof & auditability",
    manual: "Screenshots, annotations and email trails assembled by the team.",
    generic: "Often surfaced as confidence scores; page/line evidence depends on the tool.",
    kyrqen: "Locally matched source references, with exact page and line where available."
  },
  {
    label: "Cross-document weight & count checks",
    manual: "Side-by-side comparison across separate documents.",
    generic: "Capabilities vary; some workflows stop at single-file extraction.",
    kyrqen: "Rule-based comparisons across available BL, CI and PL fields."
  },
  {
    label: "Database write safety",
    manual: "Values may be re-keyed into the TMS / ERP by an operator.",
    generic: "Write behaviour depends on the integration and its configured approval policy.",
    kyrqen: "Transactional human approval gate before shipment creation or linking."
  }
] as const;

export default function ExecutiveComparisonMatrix() {
  return (
    <section
      className="landing-section landing-comparison-section"
      id="comparison"
      aria-labelledby="landing-comparison-title"
    >
      <div className="landing-section-heading landing-reveal">
        <div>
          <div className="landing-kicker">OPERATING MODEL / COMPARISON</div>
          <h2 id="landing-comparison-title">Not just extraction.<br /><span>A controlled record path.</span></h2>
        </div>
        <p>
          Compare common operating patterns with Kyrqen&apos;s documented design boundaries.
          The capabilities of manual teams and third-party AI/OCR products vary by implementation.
        </p>
      </div>

      <div className="executive-matrix-shell landing-reveal" data-spotlight>
        <div className="executive-matrix-heading">
          <span className="telemetry">CAPABILITY MATRIX / 03 APPROACHES</span>
          <span className="executive-matrix-note">ARCHITECTURE COMPARISON · NOT A VENDOR BENCHMARK</span>
        </div>
        <div className="executive-matrix-scroll" role="region" aria-label="Operating model comparison table" tabIndex={0}>
          <table className="executive-matrix">
            <thead>
              <tr>
                <th scope="col">CAPABILITY</th>
                <th scope="col">LEGACY MANUAL OPS</th>
                <th scope="col">GENERIC AI / OCR</th>
                <th scope="col" className="is-kyrqen">KYRQEN</th>
              </tr>
            </thead>
            <tbody>
              {comparisons.map((row) => (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  <td>{row.manual}</td>
                  <td>{row.generic}</td>
                  <td className="is-kyrqen">{row.kyrqen}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="executive-matrix-disclaimer">
          This matrix describes workflow characteristics, not every provider or every customer operation.
          Kyrqen&apos;s source references depend on locally matched evidence; its approval gate governs application
          shipment writes but does not certify a customs declaration or guarantee a clean shipment.
        </p>
      </div>
    </section>
  );
}
