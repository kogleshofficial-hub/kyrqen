import type { Metadata } from "next";
import { MarketingPage } from "@/components/marketing-page";
import DirectContactCard from "@/components/DirectContactCard";

export const metadata: Metadata = {
  title: "Contact Kyrqen",
  description: "Contact the Kyrqen founder about freight document checks, Global Beta onboarding and workspace pilots."
};

export default function ContactPage() {
  return (
    <MarketingPage
      eyebrow="Contact"
      title="Talk through a real freight workflow."
      description="Send a question about checking shipping files, setting up a workspace or testing Kyrqen with sample documents."
    >
      <DirectContactCard />
    </MarketingPage>
  );
}
