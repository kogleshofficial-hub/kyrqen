"use client";

import { useState } from "react";
import Link from "next/link";
import HelpTip from "@/components/HelpTip";

const tabs = [
  {
    id: "invoice",
    label: "Carrier Invoice Check",
    title: "Check carrier charges",
    body: "Compare freight, THC, BAF and seal fees with the quoted rates. Review each charge and its source before you approve it.",
    href: "/workspace/invoice-audit",
    action: "Open carrier invoice check",
    tip: "Compare a carrier invoice with the quoted charges and review any amount that does not match."
  },
  {
    id: "payment",
    label: "L/C & Payment Check",
    title: "Review payment terms",
    body: "Check a letter of credit or payment terms against the shipment details. Paste the terms in the check page and review each point.",
    href: "/workspace/protection",
    action: "Open L/C and payment check",
    tip: "Compare letter of credit and payment terms with the shipment documents."
  },
  {
    id: "supplier",
    label: "Supplier History",
    title: "Review supplier history",
    body: "See past document issues by shipper or supplier across the workspaces you can access.",
    href: "/workspace/supplier-risk",
    action: "Open supplier history",
    tip: "View earlier document issues linked to a supplier in this workspace."
  }
] as const;

export default function ExtraChecksTabs() {
  const [active, setActive] = useState<(typeof tabs)[number]["id"]>("invoice");
  const tab = tabs.find((item) => item.id === active) ?? ¶»§q«^