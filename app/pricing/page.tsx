import type {Metadata} from "next";
import Link from "next/link";
import {MarketingPage} from "@/components/marketing-page";
export const metadata:Metadata={title:"Pricing and beta access",description:"Explore Kyrqen's current beta access and planned workspace tiers."};
const plans=[
 {name:"Starter",label:"Early access",description:"A focused workspace for evaluating packet intake and review.",features:["Create an organization workspace","Upload and review supported PDF documents","Source evidence where matched","Human approval workflow"],cta:"Start free",href:"/signup?plan=starter"},
 {name:"Operations",label:"Founding Partner pilot",description:"For freight teams evaluating a shared operational review lane.",features:["Pilot onboarding conversation","Feedback-led workflow configuration","Review queue and shipment records","No automated paid billing during beta"],cta:"Explore a pilot",href:"/signup?plan=operations"},
 {name:"Pro",label:"Enterprise scoping",description:"For organizations that need to scope security, data handling and integration requirements.",features:["Technical and procurement discussion","Workflow and integration scoping","Data-processing requirements review","Commercial terms agreed before commitment"],cta:"Discuss requirements",href:"/contact?plan=pro"}
];
export default function PricingPage(){return <MarketingPage eyebrow="Pricing" title="Start with a workspace. Scale after the pilot." description="Kyrqen is in an early-access phase. These tiers describe access paths, not live subscription entitlements. No subscription checkout or automated billing is currently enabled.">
 <div className="notice-panel"><p><strong>Beta pricing notice.</strong> Starter access is currently free for evaluation. Operations and Pro are discussion-led pilot paths; pricing, volume limits and service commitments must be agreed in writing before any paid service begins.</p></div>
 <div className="page-card-grid">{plans.map(plan=><article className="page-card" key={plan.name}><p className="eyebrow">{plan.label}</p><h2>{plan.name}</h2><p>{plan.description}</p><ul>{plan.features.map(feature=><li key={feature}>{feature}</li>)}</ul><Link className="button button-dark button-large" href={plan.href}>{plan.cta}</Link></article>)}</div>
 <h2>What affects future pricing?</h2><p>Any future commercial plan may consider monthly packet volume, organization members, document-processing requirements, support scope and integrations. Those limits and prices have not been published or activated.</p>
 <h2>Frequently asked questions</h2><h3>Will I be charged when I create an account?</h3><p>No. Account creation does not activate a paid subscription. There is no payment checkout in the current beta.</p>
 <h3>Does a Pro selection enable enterprise controls?</h3><p>No. The Pro path records interest only. It does not grant certification, contractual service levels, custom hosting or additional security features.</p>
 <h3>Can I use real customer freight documents?</h3><p>Only after your organization has authorized the processing and reviewed applicable privacy, data-processing and vendor terms. Start with synthetic or properly redacted documents during evaluation.</p>
 </MarketingPage>}
