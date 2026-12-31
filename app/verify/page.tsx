import type { Metadata } from "next";
import Link from "next/link";
import { PublicSiteHeader } from "@/components/PublicSiteHeader";
import { PublicSiteFooter } from "@/components/PublicSiteFooter";

export const metadata: Metadata = {
  title: "Verification Snapshot",
  description: "A shareable, non-sensitive Kyrqen sample verification snapshot.",
  robots: { index: false, follow: false }
};

const routes: Record<string, string> = {
  "asia-europe": "Shanghai to Rotterdam",
  "intra-asia": "Port Klang to Singapore",
  "trans-pacific": "Busan to Los Angeles"
};

const knownFlags: Record<string, { label: string; severity: "red" | "amber" }> = {
  CONTAINER_CHECK_DIGIT: { label: "Container check-digit mismatch", severity: "red" },
  CROSS_DOCUMENT_GROSS: { label: "Cross-document gross-weight variance", severity: "amber" }
};

type SafeSnapshot = {
  packet: "GLOBAL-OCEAN-0148";
  route: string;
  flags: Array<{ code: string; label: string; severity: "red" | "amber" }>;
};

function parseSnapshot(encoded?: string): SafeSnapshot | null {
  if (!encoded || encoded.length > 2048) return null;
  try {
    const json = Buffer.from(encoded, "base64").toString("utf8");
    const parsed: unknown = JSON.parse(json);
    if (!parsed || typeof parsed !== "object") return null;
    const source = parsed as Record<string, unknown>;
    if (source.version !== 1 || source.packet !== "GLOBAL-OCEAN-0148") return null;
    if (typeof source.route !== "string" || !(source.route in routes)) return null;
    if (!Array.isArray(source.flags) || source.flags.length > 4) return null;
    const flags = source.flags.flatMap((flag) => {
      if (!flag || typeof flag !== "object") return [];
      const code = (flag as Record<string, unknown>).code;
      if (typeof code !== "string" || !(code in knownFlags)) return [];
      const safe = knownFlags[code];
      return [{ code, label: safe.label, severity: safe.severity }];
    });
    if (!flags.length) return null;
    return { packet: "GLOBAL-OCEAN-0148", route: source.route, flags };
  } catch {
    return null;
  }
}

export default async function VerifySnapshotPage({
  searchParams
}: {
  searchParams: Promise<{ packet?: string }>;
}) {
  const params = await searchParams;
  const snapshot = parseSnapshot(params.packet);

  return (
    <main className="kr-security-page kr-verify-page">
      <PublicSiteHeader />
      <section className="kr-security-hero">
        <div className="kr-container kr-security-hero-inner">
          <span className="kr-security-eyebrow">KYRQEN / SHARED VERIFICATION SNAPSHOT</span>
          <h1>Evidence first. Human approval always.</h1>
          <p>This link contains a non-sensitive Kyrqen sample reference and rule names only. It does not expose PDFs, customer details or the source text from a shipment.</p>
        </div>
      </section>
      <section className="kr-container kr-verify-content">
        {snapshot ? (
          <article className="kr-verify-card">
            <div className="kr-verify-banner">VERIFIED BY KYRQEN · SAMPLE SNAPSHOT</div>
            <span className="kr-label">PACKET REFERENCE</span>
            <h2>{snapshot.packet}</h2>
            <p className="kr-verify-route">Route: {routes[snapshot.route]}</p>
            <div className="kr-verify-flags">
              {snapshot.flags.map((flag) => (
                <div className="kr-verify-flag" key={flag.code}>
                  <span className={"kr-local-severity " + (flag.severity === "red" ? "is-red" : "is-amber")}>{flag.severity.toUpperCase()}</span>
                  <strong>{flag.label}</strong>
                </div>
              ))}
            </div>
            <p className="kr-verify-note">Illustrative sample findings only. This page is not a shipment clearance, document amendment or operator approval. Open the original source documents and confirm each value before taking action.</p>
          </article>
        ) : (
          <article className="kr-verify-card">
            <div className="kr-verify-banner is-invalid">SNAPSHOT UNAVAILABLE</div>
            <h2>This verification link is invalid or incomplete.</h2>
            <p>The sample snapshot may have been edited or removed. Return to Kyrqen and generate a new link from the sample workbench.</p>
          </article>
        )}
        <aside className="kr-verify-cta">
          <div>
            <span className="kr-label">START YOUR OWN REVIEW</span>
            <h2>Check your shipment documents in Kyrqen.</h2>
            <p>Run a local browser check first. Create an account only when you need an authenticated workspace record and operator approval trail.</p>
          </div>
          <Link className="kr-button kr-button-primary" href="/signup">Start Free Workspace <span aria-hidden="true">→</span></Link>
        </aside>
      </section>
      <PublicSiteFooter />
    </main>
  );
}
