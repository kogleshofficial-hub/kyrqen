import type {Metadata} from "next";
import {MarketingPage} from "@/components/marketing-page";
export const metadata:Metadata={title:"System status",description:"Kyrqen application health endpoint and monitoring disclosures."};
export default function StatusPage(){return <MarketingPage eyebrow="Status" title="Service health, with no invented uptime numbers." description="Kyrqen does not currently publish a third-party uptime history or incident SLA. The application exposes a live health endpoint for a basic application and Supabase Auth dependency check.">
 <div className="page-card-grid">
  <article className="page-card"><p className="eyebrow">Live endpoint</p><h3>Application health</h3><p>Returns current application liveness and a limited Supabase Auth dependency result. It does not test every product feature.</p><p><a href="/api/health" target="_blank" rel="noopener noreferrer">Open /api/health →</a></p></article>
  <article className="page-card"><p className="eyebrow">Monitoring</p><h3>No public uptime history</h3><p>No independent status monitor, historical uptime percentage or guaranteed incident response window is currently published.</p></article>
 </div>
 <div className="notice-panel"><p>A healthy endpoint does not guarantee that document uploads, extraction providers, database writes or every customer workflow are functioning correctly. Check the workspace UI and verify original source documents before taking operational action.</p></div>
 </MarketingPage>}
