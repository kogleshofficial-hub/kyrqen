"use client";

import { useState, type FormEvent } from "react";

export default function DirectContactCard() {
  const [copied, setCopied] = useState(false);
  const [sent, setSent] = useState(false);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name") || "").trim();
    const email = String(data.get("email") || "").trim();
    const message = String(data.get("message") || "").trim();
    if (!name || !email || !message) return;
    const subject = encodeURIComponent("Kyrqen message from " + name);
    const body = encodeURIComponent("Name: " + name + "\nReply email: " + email + "\n\n" + message);
    window.location.href = "mailto:koglesh.kyrqen@gmail.com?subject=" + subject + "&body=" + body;
    setSent(true);
  }
  async function copyEmail() {
    try {
      await navigator.clipboard.writeText("koglesh.kyrqen@gmail.com");
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return (
    <section className="rounded-xl border border-slate-200 bg-slate-50 p-5">
      <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Direct contact</p>
      <h2 className="mt-2 text-xl font-bold text-slate-900">Talk to the Kyrqen founder</h2>
      <p className="mt-2 text-slate-700">Email: <a className="font-semibold text-blue-700 underline" href="mailto:koglesh.kyrqen@gmail.com">koglesh.kyrqen@gmail.com</a></p>
      <button type="button" onClick={copyEmail} className="mt-3 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800">{copied ? "Copied ✓" : "Copy email"}</button>
      <p className="mt-3"><a href="https://www.linkedin.com/search/results/people/?keywords=Koglesh%20R.%20Murugan" target="_blank" rel="noopener noreferrer">Founder on LinkedIn ↗</a></p>
      <form onSubmit={submit} className="mt-6 grid gap-3">
        <h3 className="text-lg font-bold text-slate-900">Send a quick message</h3>
        <label className="grid gap-1 text-sm font-semibold text-slate-700">Your name<input name="name" required maxLength={100} className="rounded-lg border border-slate-300 bg-white px-3 py-2" /></label>
        <label className="grid gap-1 text-sm font-semibold text-slate-700">Your email<input name="email" type="email" required maxLength={254} className="rounded-lg border border-slate-300 bg-white px-3 py-2" /></label>
        <label className="grid gap-1 text-sm font-semibold text-slate-700">Message<textarea name="message" required minLength={5} maxLength={4000} rows={4} className="rounded-lg border border-slate-300 bg-white px-3 py-2" /></label>
        <button type="submit" className="w-fit rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-bold text-white">Open email to send</button>
        {sent ? <p role="status" className="text-sm text-emerald-700">Your email app should open with the message ready. Send it there to finish.</p> : null}
      </form>
    </section>
  );
}
