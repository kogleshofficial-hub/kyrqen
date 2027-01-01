"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import HelpTip from "@/components/HelpTip";

type Props = {
  userId: string;
  email: string;
  emailVerified: boolean;
  fullName: string;
  organizationId: string;
  organizationName: string;
  role: string;
  initialPreferences?: Partial<Preferences>;
};

type Preferences = {
  homePort: string;
  weightUnit: "KG" | "LB" | "MT";
  language: "en" | "ms" | "zh" | "es";
  strictContainer: boolean;
  strictWeight: boolean;
  weightTolerance: number;
  incoterms: boolean;
  localOcr: boolean;
};

const DEFAULTS: Preferences = {
  homePort: "MYPKG",
  weightUnit: "KG",
  language: "en",
  strictContainer: true,
  strictWeight: true,
  weightTolerance: 2,
  incoterms: true,
  localOcr: true
};

function isValidPreferences(value: Partial<Preferences>): boolean {
  return (
    (value.homePort === undefined || typeof value.homePort === "string") &&
    (value.weightUnit === undefined || ["KG", "LB", "MT"].includes(value.weightUnit)) &&
    (value.language === undefined || ["en", "ms", "zh", "es"].includes(value.language)) &&
    (value.strictContainer === undefined || typeof value.strictContainer === "boolean") &&
    (value.strictWeight === undefined || typeof value.strictWeight === "boolean") &&
    (value.weightTolerance === undefined || (typeof value.weightTolerance === "number" && value.weightTolerance >= 0 && value.weightTolerance <= 5)) &&
    (value.inc¶»§q«^