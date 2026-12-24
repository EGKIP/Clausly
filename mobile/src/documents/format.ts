import type { DocumentStatus, DocumentType, RiskLevel } from "./types";

export const TYPE_LABELS: Record<DocumentType, string> = {
  lease: "Lease",
  auto: "Auto",
  employment: "Employment",
  service: "Service",
  nda: "NDA",
  other: "Other",
};

export const RISK_LABELS: Record<RiskLevel, string> = {
  low: "Low risk",
  medium: "Medium risk",
  high: "High risk",
  needs_review: "Needs review",
};

export const STATUS_LABELS: Partial<Record<DocumentStatus, string>> = {
  pending: "Analyzing",
  analyzing: "Analyzing",
  failed: "Needs attention",
};

// `end_date` is a calendar date (YYYY-MM-DD). Format it without a timezone shift.
export function formatEndDate(value: string | null): string | null {
  const match = value ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value) : null;
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
