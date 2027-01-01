"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const tabs = [
  { label: "Carrier Invoice Check", href: "/workspace/invoice-audit", detail: "Compare carrier charges with the rates you agreed." },
  { label: "L/C & Payment Check", href: "/workspace/protection", detail: "Review payment terms against your shipment documents." },
  { label: "Supplier History", href: "/workspace/supplier-risk", detail: "See past document issues linked to each supplier." }
];

export default function ExtraChecksTabs() {
  const pathname = usePathname();
  return (
    <nav className="extra-check-tabs" aria-label="Extra checks">
      {tabs.map(tab => (
        <Link key={tab.href} href={tab.href} className={pathname.startsWith(tab.href) ? "extra-check-tab is-active" : "extra-check-tab"} aria-current={pathname.startsWith(tab.href) ? "page" : undefined}>
          <strong>{tab.label}</strong>
          <small>{tab.detail}</small>
        </Link>
      ))}
    </nav>
  );
}
