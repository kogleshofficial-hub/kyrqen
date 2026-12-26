import type {Metadata} from "next";
import Link from "next/link";
import {MarketingPage} from "@/components/marketing-page";
export const metadata:Metadata={title:"Contact and Founding Partner inquiries",description:"Contact Kyrqen about early-access workspace evaluation and logistics workflow pilots."};
export default async function ContactPage({searchParams}:{searchParams:Promise<{plan?:string}>}) {
 const query=await searchParams;
 const plan=query.plan==="pro"?"Pro / enterprise scoping":query.plan==="operations"?"Operations / Founding Partner pilot":"General beta inquiry";
 return <MarketingPage eyebrow="Contact" title="Talk through a real freight workflow." description="For a Founding Partner discussion, start with the context of your document flow, current review steps and the safeguards your organization needs.">
  <div className="page-card-grid">
   <article className="page-card"><p className="eyebrow">Selected inquiry</p><h2>{plan}</h2><p>Creating an account does not activate paid billing or commit your organization to a subscription.</p><Link className="button button-dark button-large" href="/signup?plan=operations">Create a pilot workspace</Link></article>
   <article className="page-card"><p className="eyebrow">Public project contact</p><h2>GitHub</h2><p>Use the public repository for technical issues. Do not post credentials, personal data or confidential shipment documents in public.</p><p><a href="https://github.com/kogleshofficial-hub/kyrqen" target="_blank" rel="noopener noreferrer">Kyrqen repository →</a></p></article>
  </div>
  <div className="notice-panel"><p>A dedicated company-domain support, security and founders mailbox has not been verified as active, so this page does not publish placeholder addresses that could fail. Add the branded inboxes after DNS and mailbox routing are confirmed.</p></div>
 </MarketingPage>;
}
