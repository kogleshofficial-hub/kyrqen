import type {Metadata} from "next";
import Link from "next/link";
import {PasswordRecoveryForm} from "@/components/password-recovery-form";
export const metadata:Metadata={title:"Forgot password",robots:{index:false,follow:true}};
export default function ForgotPasswordPage(){return <main className="auth-shell">
 <Link className="wordmark auth-brand" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link>
 <section className="auth-card"><div className="eyebrow">ACCOUNT RECOVERY</div><h1>Reset your password.</h1><p className="auth-intro">Enter the email address associated with your Kyrqen account. We will show the same confirmation either way.</p><PasswordRecoveryForm mode="forgot"/><p className="auth-switch"><Link href="/login">Return to sign in</Link></p></section>
 <Link className="auth-back" href="/">← Back to Kyrqen</Link></main>}
