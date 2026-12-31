"use client";

import { useState, type FormEvent } from "react";

const founderEmail = "koglesh.kyrqen@gmail.com";

export default function DirectContactCard() {
  const [copied, setCopied] = useState(false);
  const [status, setStatus] = useState("");

  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(founderEmail);
      setCopied(true);
      setStatus("");
    } catch {
      setCopied(false);
      setStatus("Copy is not available here. Select the email address above.");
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

    if (!name || !email || !company || !message) {
      setStatus("Please complete all four fields.");
      return;
    }

    const subject = encodeURIComponent("Kyrqen message from " + name);
    const body = encodeURIComponent(
      "Name: " + name + "\nWork email: " + email + "\nCompany / Port: " + company + "\n\n" + message
    );
    window.location.href = "mailto:" + founderEmail + "?subject=" + subject + "&body=" + body;
    setStatus("Your email app should open with the message ready. Select Send there to finish.");
  }

  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
      <section className="min-w-0 rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Direct founder contact</p>
        <h2 className="mt-3 text-xl font-semibold text-[#0F172A]">Contact the founder</h2>
        <p className="mt-3 leading-relaxed text-[#334155]">Email: <a className="break-all font-semibold text-blue-700 underline underline-offset-2" href={"mailto:" + founderEmail}>{founderEmail}</a></p>
        <button
          type="button"
          onClick={copyEmail}
          className="mt-4 inline-flex min-h-10 items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          {copied ? "Copied ✓" : "Copy email"}
        </button>
        <p className="mt-5">
          <a
            className="font-semibold text-blue-700 underline underline-offset-2"
            href="https://www.linkedin.com/in/koglesh-r-murugan-020450430"
            target="_blank"
            rel="noopener noreferrer"
          >
            Founder on LinkedIn ↗
          </a>
        </p>
        <p className="mt-5 leading-relaxed text-[#334155]">Reach out directly for Global Beta onboarding, custom freight rule requests, or partnership questions.</p>
        {status && !status.startsWith("Your email app") ? <p className="mt-4 text-sm text-amber-800" role="status">{status}</p> : null}
      </section>

      <section className="min-w-0 rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Quick message</p>
        <h2 className="mt-3 text-xl font-semibold text-[#0F172A]">Send a message</h2>
        <form onSubmit={submit} className="mt-5 grid gap-4">
          <label className="grid gap-1.5 text-sm font-semibold text-[#334155]">
            Your Name
            <input name="name" type="text" autoComplete="name" required maxLength={100} className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100" />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold text-[#334155]">
            Work Email
            <input name="email" type="email" autoComplete="email" required maxLength={254} className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100" />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold text-[#334155]">
            Company / Port
            <input name="company" type="text" required maxLength={160} className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100" />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold text-[#334155]">
            How can we help?
            <textarea name="message" required minLength={5} maxLength={4000} rows={5} className="w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm leading-relaxed text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100" />
          </label>
          <button type="submit" className="inline-flex min-h-11 items-center justify-center rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">
            Send message →
          </button>
          <p className="text-xs leading-relaxed text-slate-600">Submitting opens your email app with the message ready. You still need to select Send in that app.</p>
          {status.startsWith("Your email app") ? <p className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm leading-relaxed text-blue-900" role="status">{status}</p> : null}
        </form>
      </section>
    </div>
  );
}
