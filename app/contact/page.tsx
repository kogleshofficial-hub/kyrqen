import type { Metadata } from "next";
import { MarketingPage } from "@/components/marketing-page";
import DirectContactCard from "@/components/DirectContactCard";

export const metadata: Metadata = {
  title: "Contact Kyrqen",
  description: "Contact the Kyrqen founder about freight document checks, Global Beta and workspace pilots."
};

export default async function ContactPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const query = await searchParams;
  const selectedTopic = query.plan === "pro"
    ? "Pro workspace question"
    : query.plan === "operations"
      ? "Forwarder workspace question"
      : "General question";

  return (
    <MarketingPage
      eyebrow="Contact"
      title="Talk through a real freight workflow."
      description="Ask about checking shipping files, setting up a workspace or trying Kyrqen with sample documents."
    >
      <DirectContactCard selectedTopic={selectedTopic} />
    </MarketingPage>
  );
}
