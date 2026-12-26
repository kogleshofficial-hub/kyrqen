import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = {
  title: "Create account",
  robots: {
    index: false,
    follow: true
  }
};

export default function SignupPage() {
  return (
    <main className="auth-shell">
      <Link className="wordmark auth-brand" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link>
      <section className="auth-card">
        <div className="eyebrow">CREATE YOUR ACCESS</div>
        <h1>Build your workspace.</h1>
        <p className="auth-intro">Create an account, verify your email and establish your organization&apos;s private operating space.</p>
        <AuthForm mode="signup" />
        <p className="auth-legal">Use an email address you control. Organization access should be granted only to authorized teammates.</p>
      </section>
      <Link className="auth-back" href="/">← Back to Kyrqen</Link>
    </main>
  );
}
