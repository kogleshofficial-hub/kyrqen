import type {Metadata} from "next";
import Link from "next/link";
import {PasswordRecoveryForm} from "@/components/password-recovery-form";
export const metadata:Metadata={title:"Set a new password",robots:{index:false,follow:true}};
export default function ResetPasswordPage(){return <main className="auth-shell">
 <Link className="wordmark auth-brand" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link>
 <section className="auth-card"><div className="eyebrow">ACCOUNT RECOVERY</div><h1>Choose a new password.</h1><p className="auth-intro">Use at least eight characters. This page requires a valid recovery session from your email link.</p><PasswordRecoveryForm mode="reset"/><p className="auth-switch"><Link href="/login">Return to sign in</Link></p></section>
 <Link className="auth-back" href="/">← Back to Kyrqen</Link></main>}
