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

// Whole calendar days from today, worded for display. Rounded because a DST change
// makes a day 23 or 25 hours long.
export function formatDayCount(value: string, now: Date = new Date()): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((date.getTime() - today.getTime()) / 86_400_000);
  if (days === 0) return "Today";
  const unit = Math.abs(days) === 1 ? "day" : "days";
  return days < 0 ? `${-days} ${unit} ago` : `In ${days} ${unit}`;
}
