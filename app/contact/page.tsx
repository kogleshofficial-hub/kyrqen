import type { Metadata } from "next";
import { PublicPageShell } from "@/components/PublicPageShell";
import DirectContactCard from "@/components/DirectContactCard";
import ContactMessageForm from "@/components/ContactMessageForm";

export const metadata: Metadata = {
  title: "Contact Kyrqen",
  description: "Contact the Kyrqen founder about Global Beta onboarding, freight rules or partnerships."
};

export default function ContactPage() {
  return (
    <PublicPageShell
      eyebrow="Contact"
      title="Talk through a real freight workflow."
      description="Ask about Global Beta onboarding, custom freight rules or a possible partnership."
    >
      <div className="grid gap-6 md:grid-cols-2">
        <DirectContactCard />
        <ContactMessageForm />
      </div>
    </PublicPageShell>
  );
}
