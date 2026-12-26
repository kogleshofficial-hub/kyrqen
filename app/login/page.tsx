import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = {
  title: "Sign in",
  robots: {
    index: false,
    follow: true
  }
};

export default function LoginPage() {
  return (
    <main className="auth-shell">
      <Link className="wordmark auth-brand" href="/"><span className="brand-symbol">K</span><span>kyrqen</span></Link>
      <section className="auth-card">
        <div className="eyebrow">YOUR OPERATIONS WORKSPACE</div>
        <h1>Welcome back.</h1>
        <p className="auth-intro">Sign in to access your organization&apos;s shipment records and documents.</p>
        <AuthForm mode="login" />
        <p className="auth-legal">Access is governed by your organization&apos;s membership and permissions.</p>
      </section>
      <Link className="auth-back" href="/">← Back to Kyrqen</Link>
    </main>
  );
}
