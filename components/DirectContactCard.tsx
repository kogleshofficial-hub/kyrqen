"use client";

import { useState } from "react";

const CONTACT_EMAIL = "koglesh.kyrqen@gmail.com";

export default function DirectContactCard() {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  async function copyEmail() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(CONTACT_EMAIL);
      } else {
        const field = document.createElement("textarea");
        field.value = CONTACT_EMAIL;
        field.setAttribute("readonly", "");
        field.style.position = "absolute";
        field.style.left = "-9999px";
        document.body.appendChild(field);
        field.select();
        const copiedToClipboard = document.execCommand("copy");
        document.body.removeChild(field);
        if (!copiedToClipboard) throw new Error("Copy was not available.");
      }
      setCopied(true);
      setCopyFailed(false);
    } catch {
      setCopied(false);
      setCopyFailed(true);
    }
  }

  return (
    <section className="public-page-card h-full">
      <p className="public-page-eyebrow">Direct founder contact</p>
      <h2>Talk directly with the founder</h2>
      <p>
        Email:{" "}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
      </p>
      <button type="button" className="public-contact-copy" onClick={copyEmail}>
        {copied ? "Copied ✓" : "Copy email"}
      </button>
      <p className="public-contact-link">
        <a href="https://www.linkedin.com/in/koglesh-murugan" target="_blank" rel="noopener noreferrer">
          Founder on LinkedIn ↗
        </a>
      </p>
      <p>Reach out directly for Global Beta onboarding, custom freight rule requests, or partnership questions.</p>
      {copyFailed ? <p className="public-contact-error" role="status">Copy did not work. Select the email address above to copy it.</p> : null}
    </section>
  );
}
