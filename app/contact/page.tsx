import type { Metadata } from "next";
import DirectContactCard from "@/components/DirectContactCard";
import { PublicPageShell } from "@/components/PublicPageShell";

export const metadata: Metadata = {
  title: "Contact Kyrqen",
  description: "Contact the Kyrqen founder about Global Beta setup, freight rules or partnerships."
};

export default function ContactPage() {
  return (
    <PublicPageShell
      eyebrow="Contact"
      title="Talk through a real freight workflow."
      description="Reach out about checking shipping files, setting up a workspace or testing Kyrqen with sample documents."
    >
      <DirectContactCard />
    </PublicPageShell>
  );
}
