import { LIST_COLUMNS, toListItem, toRiskLevel, type DocumentListItem, type RiskLevel } from "./types";

// Columns the detail screen shows. storage_path, file_name and the raw
// error_message are deliberately not read.
export const DETAIL_COLUMNS =
  `${LIST_COLUMNS},jurisdiction,page_count,monthly_value,effective_date,notice_window_days,summary_short,summary,tags,failure_category` as const;
export const CLAUSE_COLUMNS =
  "id,title,category,risk_level,page_number,source_quote,plain_english,why_it_matters" as const;

export type ClauseItem = {
  id: string;
  title: string;
  category: string;
  riskLevel: RiskLevel;
  page: number | null;
  sourceQuote: string;
  plainEnglish: string;
  whyItMatters: string;
};

export type DocumentDetail = DocumentListItem & {
  jurisdiction: string | null;
  pageCount: number | null;
  monthlyValue: number | null;
  effectiveDate: string | null;
  /** Last day to give notice (`YYYY-MM-DD`), derived like the web. */
  noticeBy: string | null;
  summary: string | null;
  tags: string[];
  failureCategory: string | null;
  clauses: ClauseItem[];
};

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value : null;

const positive = (value: unknown): number | null => {
  const number = typeof value === "string" ? Number(value) : value;
  return typeof number === "number" && Number.isFinite(number) && number > 0 ? number : null;
};

// Calendar arithmetic in UTC, so neither the device timezone nor a DST change shifts the day.
export function daysBefore(date: string, days: number): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!match) return null;
  const value = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) - days));
  return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
}

// Same list and fallback as the web's normalizeClauseCategory (src/lib/db/adapters.ts):
// the stored value is free text from the analysis.
export const CLAUSE_CATEGORIES = [
  "Term",
  "Renewal",
  "Termination",
  "Payment",
  "Liability",
  "IP",
  "Dispute",
  "Privacy",
] as const;

export function toClauseCategory(value: unknown): string {
  const stored = typeof value === "string" ? value.toLowerCase() : "";
  return CLAUSE_CATEGORIES.find((category) => category.toLowerCase() === stored) ?? "Term";
}

export function toClauseItem(row: unknown): ClauseItem | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  const id = text(r.id);
  if (!id) return null;
  return {
    id,
    title: text(r.title) ?? "Untitled clause",
    category: toClauseCategory(r.category),
    riskLevel: toRiskLevel(r.risk_level) ?? "needs_review",
    page: positive(r.page_number),
    sourceQuote: text(r.source_quote) ?? "",
    plainEnglish: text(r.plain_english) ?? "",
    whyItMatters: text(r.why_it_matters) ?? "This clause may be worth reviewing in context.",
  };
}

export function toDocumentDetail(row: unknown, clauseRows: readonly unknown[]): DocumentDetail | null {
  const item = toListItem(row);
  if (!item) return null;
  const r = row as Record<string, unknown>;
  const noticeDays = positive(r.notice_window_days);
  return {
    ...item,
    jurisdiction: text(r.jurisdiction),
    pageCount: positive(r.page_count),
    monthlyValue: positive(r.monthly_value),
    effectiveDate: text(r.effective_date),
    noticeBy: item.endDate && noticeDays ? daysBefore(item.endDate, noticeDays) : null,
    summary: text(r.summary) ?? text(r.summary_short),
    tags: Array.isArray(r.tags) ? r.tags.filter((tag): tag is string => text(tag) !== null) : [],
    failureCategory: text(r.failure_category),
    clauses: clauseRows.flatMap((clause) => toClauseItem(clause) ?? []),
  };
}
