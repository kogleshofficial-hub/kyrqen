import { NextResponse } from "next/server";

const CONTACT_EMAIL = "koglesh.kyrqen@gmail.com";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type ContactPayload = {
  name?: unknown;
  email?: unknown;
  company?: unknown;
  message?: unknown;
  website?: unknown;
};

function cleanField(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

export async function POST(request: Request) {
  let parsed: unknown;

  try {
    parsed = await request.json();
  } catch {
    return NextResponse.json({ message: "Enter your details and try again." }, { status: 400 });
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return NextResponse.json({ message: "Enter your details and try again." }, { status: 400 });
  }

  const body = parsed as ContactPayload;

  const name = cleanField(body.name, 100);
  const email = cleanField(body.email, 254);
  const company = cleanField(body.company, 160);
  const message = cleanField(body.message, 4000);
  const website = cleanField(body.website, 200);

  if (website) {
    return NextResponse.json({ ok: true });
  }

  if (!name || !email || !EMAIL_PATTERN.test(email) || !company || message.length < 5) {
    return NextResponse.json(
      { message: "Enter your name, a valid email, your company or port, and a message." },
      { status: 400 }
    );
  }

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.KYRQEN_CONTACT_FROM;

  if (!apiKey || !from) {
    return NextResponse.json(
      { message: `The contact form is not set up yet. Please email ${CONTACT_EMAIL} instead.` },
      { status: 503 }
    );
  }

  const emailBody = [
    "New message from the Kyrqen contact page",
    "",
    `Name: ${name}`,
    `Work email: ${email}`,
    `Company / Port: ${company}`,
    "",
    "Message:",
    message
  ].join("\n");

  try {
    const result = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from,
        to: [CONTACT_EMAIL],
        reply_to: email,
        subject: `Kyrqen contact message from ${name}`,
        text: emailBody
      }),
      cache: "no-store"
    });

    if (!result.ok) {
      return NextResponse.json(
        { message: "We could not send your message right now. Please email " + CONTACT_EMAIL + "." },
        { status: 502 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { message: "We could not send your message right now. Please email " + CONTACT_EMAIL + "." },
      { status: 502 }
    );
  }
}
