"use client";

import { useState, type FormEvent } from "react";

const FOUNDER_EMAIL = "koglesh.kyrqen@gmail.com";

export default function DirectContactCard({ selectedTopic }: { selectedTopic: string }) {
  const [copied, setCopied] = useState(false);
  const [messagePrepared, setMessagePrepared] = useState(false);

  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(FOUNDER_EMAIL);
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

    if (!name || !email || !company || !message) return;

    const subject = encodeURIComponent("Kyrqen message from " + name);
    const body = encodeURIComponent(
      "Name: " + name +
      "\nWork email: " + email +
      "\nCompany / Port: " + company +
      "\nTopic: " + selectedTopic +
      "\n\nHow can we help?\n" + message
    );

    window.location.href = "mailto:" + FOUNDER_EMAIL + "?subject=" + subject + "&body=" + body;
    setMessagePrepared(true);
  }

  const inputClass = "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-100";
  const labelClass = "grid gap-1 text-sm font-semibold text-slate-700";

  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
      <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-blue-700">Direct founder contact</p>
        <h2 className="mt-3 text-xl font-semibold text-slate-900">Talk to the Kyrqen founder</h2>
        <p className="mt-4 break-words text-sm leading-relaxed text-slate-700">
          Email: <a className="font-semibold text-blue-700 underline underline-offset-2" href="mailto:koglesh.kyrqen@gmail.com">{FOUNDER_EMAIL}</a>
        </p>
        <button
          type="button"
          onClick={copyEmail}
          className="mt-4 inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          aria-live="polite"
        >
          {copied ? "Copied ✓" : "Copy email"}
        </button>
        <p className="mt-4 text-sm">
          <a className="font-semibold text-blue-700 underline underline-offset-2" href="https://www.linkedin.com/in/koglesh-murugan" target="_blank" rel="noopener noreferrer">Founder on LinkedIn ↗</a>
        </p>
        <p className="mt-5 leading-relaxed text-slate-700">Reach out directly for Global Beta onboarding, custom freight rule requests, or partnership questions.</p>
      </article>

      <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-blue-700">Quick message</p>
        <h2 className="mt-3 text-xl font-semibold text-slate-900">Send a message</h2>
        <form onSubmit={submit} className="mt-5 grid gap-4">
          <label className={labelClass}>
            Your Name
            <input className={inputClass} name="name" type="text" autoComplete="name" required minLength={2} maxLength={100} />
          </label>
          <label className={labelClass}>
            Work Email
            <input className={inputClass} name="email" type="email" autoComplete="email" required maxLength={254} />
          </label>
          <label className={labelClass}>
            Company / Port
            <input className={inputClass} name="company" type="text" autoComplete="organization" required minLength={2} maxLength={160} />
          </label>
          <label className={labelClass}>
            How can we help?
            <textarea className={inputClass} name="message" required minLength={5} maxLength={4000} rows={5} />
          </label>
          <button
            type="submit"
            className="inline-flex min-h-11 w-fit items-center justify-center rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Send message →
          </button>
          {messagePrepared ? (
            <p role="status" className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm leading-relaxed text-blue-900">
              Your email app should open with the message ready. Send it there to finish.
            </p>
          ) : null}
        </form>
      </article>
    </div>
  );
}
