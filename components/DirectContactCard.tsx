"use client";

import { useState, type FormEvent } from "react";

const email = "koglesh.kyrqen@gmail.com";

export default function DirectContactCard() {
  const [copied, setCopied] = useState(false);
  const [prepared, setPrepared] = useState(false);

  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(email);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    const name = String(data.get("name") || "").trim();
    const replyEmail = String(data.get("email") || "").trim();
    const company = String(data.get("company") || "").trim();
    const message = String(data.get("message") || "").trim();
    const subject = encodeURIComponent("Kyrqen message from " + name);
    const body = encodeURIComponent("Name: " + name + "\nWork email: " + replyEmail + "\nCompany / Port: " + company + "\n\n" + message);
    window.location.href = "mailto:" + email + "?subject=" + subject + "&body=" + body;
    setPrepared(true);
  }

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Direct founder contact</p>
        <h2 className="mt-3 text-lg font-semibold text-slate-900">Talk to the Kyrqen founder</h2>
        <p className="mt-3 break-all leading-relaxed text-slate-700"><a href={"mailto:" + email}>{email}</a></p>
        <button type="button" onClick={copyEmail} className="mt-4 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-50">{copied ? "Copied ✓" : "Copy email"}</button>
        <p className="mt-4"><a href="https://www.linkedin.com/in/koglesh-r-murugan-020450430" target="_blank" rel="noopener noreferrer">Founder on LinkedIn ↗</a></p>
        <p className="mt-5 leading-relaxed text-slate-700">Reach out directly for Global Beta onboarding, custom freight rule requests, or partnership questions.</p>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Quick message</p>
        <h2 className="mt-3 text-lg font-semibold text-slate-900">How can we help?</h2>
        <form onSubmit={submit} className="mt-5 grid gap-4">
          <label className="grid gap-1.5 text-sm font-semibold text-slate-800">Your Name<input name="name" required maxLength={100} autoComplete="name" className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-slate-900" /></label>
          <label className="grid gap-1.5 text-sm font-semibold text-slate-800">Work Email<input name="email" type="email" required maxLength={254} autoComplete="email" className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-slate-900" /></label>
          <label className="grid gap-1.5 text-sm font-semibold text-slate-800">Company / Port<input name="company" required maxLength={160} className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-slate-900" /></label>
          <label className="grid gap-1.5 text-sm font-semibold text-slate-800">How can we help?<textarea name="message" required minLength={5} maxLength={4000} rows={4} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900" /></label>
          <button type="submit" className="min-h-11 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-700">Send message →</button>
          {prepared ? <p role="status" className="text-sm leading-relaxed text-emerald-700">Your email app should open with the message ready. Send it there to complete delivery.</p> : null}
        </form>
      </section>
    </div>
  );
}
