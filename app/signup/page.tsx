import type {Metadata} from "next";
import Link from "next/link";
import {AuthForm} from "@/components/auth-form";
export const metadata:Metadata={title:"Create account",robots:{index:false,follow:true}};
type Plan="starter"|"operations"|"pro";
export default async function SignupPage({searchParams}:{searchParams:Promise<{plan?:string}>}) {
 const params=await searchParams;
 const plan:Plan|undefined=params.plan==="starter"||params.plan==="operations"||params.plan==="pro"?params.plan:undefined;
 const planLabel=plan==="starter"?"Starter Shipper":plan==="operations"?"Growth Forwarder / Beta Founder interest":plan==="pro"?"Multi-Branch & Broker Pro interest":null;
 return <main className="auth-shell">
  <Link className="wordmark auth-brand" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link>
  <section className="auth-card">
   <div className="eyebrow">CREATE YOUR ACCESS</div><h1>Create your workspace.</h1>
   <p className="auth-intro">Create an account, verify your email and establish your organization&apos;s private operating space.</p>
   <div className="auth-beta-banner" role="note">
    <strong>100% Free During Global Beta — No Credit Card Required</strong>
    <span>No payment details are requested and no paid plan is activated. Your selected plan is an expression of interest only.</span>
   </div>
   {planLabel?<p className="form-success">Selected interest: {planLabel}. This does not activate paid billing or change workspace permissions.</p>:null}
   <AuthForm mode="signup" requestedPlan={plan}/>
   <p className="auth-legal">Use an email address you control. Organization access should be granted only to authorized teammates.</p>
  </section>
  <Link className="auth-back" href="/">← Back to Kyrqen</Link>
 </main>;
}
