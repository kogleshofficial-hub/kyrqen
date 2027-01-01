"use client";

import { useState, type FormEvent } from "react";

type FormState = "idle" | "sending" | "success" | "error";

export default function ContactMessageForm() {
  const [state, setState] = useState<FormState>("idle");
  const [errorMessage, setErrorMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === "sending") return;

    const form = event.currentTarget;
    const data = new FormData(form);
    const payload = {
      name: String(data.get("name") || "").trim(),
      email: String(data.get("email") || "").trim(),
      company: String(data.get("company") || "").trim(),
      message: String(data.get("message") || "").trim(),
      website: String(data.get("website") || "").trim()
    };

    if (!payload.name || !payload.email || !payload.company || payload.message.length < 5) {
      setState("error");
      setErrorMessage("Complete every field with a valid email address.");
      return;
    }

    setState("sending");
    setErrorMessage("");

    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload)
      });
      const result = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          typeof result?.message === "string"
            ? result.message
            : "We could not send your message. Please email koglesh.kyrqen@gmail.com."
        );
      }

      form.reset();
      setState("success");
    } catch (error) {
      setState("error");
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "We could not send your message. Please email koglesh.kyrqen@gmail.com."
      );
    }
  }

  return (
    <section className="public-page-card h-full">
      <p className="public-page-eyebrow">Quick message</p>
      <h2>Send a message</h2>
      <p>Share a few details and the Kyrqen team will reply by email.</p>

      <form className="public-contact-form" onSubmit={submit}>
        <label>
          <span>Your Name</span>
          <input name="name" type="text" autoComplete="name" maxLength={100} required />
        </label>

        <label>
          <span>Work Email</span>
          <input name="email" type="email" autoComplete="email" maxLength={254} required />
        </label>

        <label>
          <span>Company / Port</span>
          <input name="company" type="text" autoComplete="organization" maxLength={160} required />
        </label>

        <label>
          <span>How can we help?</span>
          <textarea name="message" minLength={5} maxLength={4000} rows={5} required />
        </label>

        <label className="public-contact-honeypot" aria-hidden="true">
          <span>Leave this field empty</span>
          <input name="website" type="text" tabIndex={-1} autoComplete="off" />
        </label>

        <button type="submit" disabled={state === "sending"}>
          {state === "sending" ? "Sending..." : "Send message →"}
        </button>

        {state === "success" ? (
          <p className="public-contact-success" role="status" aria-live="polite">
            Message received. We will reply to your email shortly.
          </p>
        ) : null}

        {state === "error" ? (
          <p className="public-contact-error" role="alert">{errorMessage}</p>
        ) : null}
      </form>
    </section>
  );
}
