"use client";

import { useState, type FormEvent } from "react";

export default function DirectContactCard() {
  const [copied, setCopied] = useState(false);
  const [ready, setReady] = useState(false);

  async function copyEmail() {
    try {
      await navigator.clipboard.writeText("koglesh.kyrqen@gmail.com");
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
    const email = String(data.get("email") || "").trim();
    const company = String(data.get("company") || "").trim();
    const message = String(data.get("message") || "").trim();
    const subject = encodeURIComponent("Kyrqen message from " + name);
    const body = encodeURIComponent("Name: " + name + "\nWork email: " + email + "\nCompany / Port: " + company + "\n\n" + message);
    window.location.href = "mailto:koglesh.kyrqen@gmail.com?subject=" + subject + "&body=" + body;
    setReady(true);
  }

  const inputClass = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200";

  return (
    <div className="grid gap-5 md:grid-cols-2">
      <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Direct founder contact</p>
        <h2 className="mt-2 text-xl font-semibold text-slate-900">Talk to the Kyrqen founder</h2>
        <p className="mt-3 text-sm leading-relaxed text-slate-700">Email: <a className="font-semibold text-blue-700 underline" href="mailto:koglesh.kyrqen@gmail.com">koglesh.kyrqen@gmail.com</a></p>
        <button type="button" onClick={copyEmail} className="mt-3 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50">{copied ? "Copied ✓" : "Copy email"}</button>
        <p className="mt-5"><a className="font-semibold text-blue-700 underline" href="https://www.linkedin.com/in/koglesh-r-murugan-020450430" target="_blank" rel="noopener noreferrer">Founder on LinkedIn ↗</a></p>
        <p className="mt-5 text-sm leading-relaxed text-slate-700">Reach out directly for Global Beta onboarding, custom freight rule requests, or partnership questions.</p>
      </article>

      <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Quick message</p>
        <h2 className="mt-2 text-xl font-semibold text-slate-900">How can we help?</h2>
        <form onSubmit={submit} className="mt-5 grid gap-3">
          <label className="text-sm font-semibold text-slate-700">Your Name<input className={inputClass} name="name" autoComplete="name" required maxLength={100} /></label>
          <label className="text-sm font-semibold text-slate-700">Work Email<input className={inputClass} name="email" type="email" autoComplete="email" required maxLength={254} /></label>
          <label className="text-sm font-semibold text-slate-700">Company / Port<input className={inputClass} name="company" required maxLength={160} /></label>
          <label className="text-sm font-semibold text-slate-700">How can we help?<textarea className={inputClass} name="message" required minLength={5} maxLength={4000} rows={4} /></label>
          <button type="submit" className="mt-1 w-fit rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700">Send message →</button>
          {ready ? <p role="status" className="text-sm leading-relaxed text-slate-700">Your email app should open with the message ready. Send it there to finish.</p> : null}
        </form>
      </article>
    </div>
  );
}
