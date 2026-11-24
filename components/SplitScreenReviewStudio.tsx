"use client";

import type { ComponentProps } from "react";
import { DocumentReviewStudio } from "@/components/DocumentReviewStudio";

type SplitScreenReviewStudioProps = ComponentProps<typeof DocumentReviewStudio>;

export function SplitScreenReviewStudio(props: SplitScreenReviewStudioProps) {
  return <DocumentReviewStudio {...props} />;
}
