"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOutAction } from "@/app/actions";
import OperationsCopilot, { type OperationsCopilotContext } from "@/components/OperationsCopilot";
import HelpTip from "@/components/HelpTip";

type WorkspaceSearchPayload = {
  results?: Array<{ id: string; label: string; description: string; href: string; kind: "shipment" | "document" }>;
  error?: string;
  partial?: boolean;
};

const destinations = [
  { label: "Check Files", href: "/dashboard", description: "Drop your Bill of Lading, Invoice, or Packing List here to check for mistakes." },
  { label: "Needs Review", href: "/workspace/queue", description: "Files where Kyrqen spotted a container, weight, or date mistake that needs your check." },
  { label: "Approved Files", href: "/workspace/vault", description: "Shipments you have already checked and approved. Download CSV or JSON here." },
  { label: "Extra Checks", href: "/dashboard/tools", description: "Check carrier invoices for overcharges, review L/C terms, or view past supplier errors." },
  { label: "Settings & Account", href: "/dashboard/settings", description: "Update your name, company details, default weight unit, and check rules." }
];

function isActive(pathname: string, href: string) {
  return pathname === href || (href !== "/dashboard" && href !== "/security" && href !== "/pricing" && pathname.startsWith(href + "/¶»§q«^