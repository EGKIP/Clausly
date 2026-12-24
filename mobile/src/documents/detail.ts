import type { DocumentStatus, DocumentType, RiskLevel } from "./types";
import { toListItem } from "./types";

// Columns the detail screen reads. Mirrors public.documents / clauses / dates in
// @clausly/shared. `storage_path` and the file itself are deliberately not read.
export const DETAIL_COLUMNS =
  "id,title,party,document_type,status,risk_level,end_date,created_at,jurisdiction,page_count,effective_date,notice_window_days,summary_short,summary,error_message,failure_category" as const;
export const CLAUSE_COLUMNS =
  "id,title,category,risk_level,page_number,source_quote,plain_english,why_it_matters" as const;
export const DATE_COLUMNS = "id,label,date_value,kind,description" as const;

export type ClauseItem = {
  id: string;
  title: string;
  category: string;
  riskLevel: RiskLevel;
  pageNumber: number;
  sourceQuote: string;
  plainEnglish: string;
  whyItMatters: string | null;
};

export type KeyDate = {
  id: string;
  label: string;
  /** `YYYY-MM-DD`. */
  dateValue: string;
  kind: string;
  description: string | null;
};

export type DocumentDetail = {
  id: string;
  title: string;
  party: string | null;
  documentType: DocumentType;
  status: DocumentStatus;
  riskLevel: RiskLevel | null;
  endDate: string | null;
  effectiveDate: string | null;
  noticeWindowDays: number | null;
  jurisdiction: string | null;
  pageCount: number;
  summary: string | null;
  failureCategory: string | null;
  clauses: ClauseItem[];
  dates: KeyDate[];
};

const RISKS: readonly string[] = ["low", "medium", "high", "needs_review"];
const str = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function toClause(row: unknown): ClauseItem | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  const id = str(r.id);
  const title = str(r.title);
  if (!id || !title) return null;
  const risk = str(r.risk_level);
  return {
    id,
    title,
    category: str(r.category) ?? "General",
    riskLevel: (risk && RISKS.includes(risk) ? risk : "needs_review") as RiskLevel,
    pageNumber: num(r.page_number) ?? 1,
    sourceQuote: str(r.source_quote) ?? "",
    plainEnglish: str(r.plain_english) ?? "",
    whyItMatters: str(r.why_it_matters),
  };
}

export function toKeyDate(row: unknown): KeyDate | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  const id = str(r.id);
  const label = str(r.label);
  const dateValue = str(r.date_value);
  if (!id || !label || !dateValue || !/^\d{4}-\d{2}-\d{2}/.test(dateValue)) return null;
  return { id, label, dateValue, kind: str(r.kind) ?? "deadline", description: str(r.description) };
}

export function toDetail(row: unknown, clauses: unknown[], dates: unknown[]): DocumentDetail | null {
  const base = toListItem(row);
  if (!base) return null;
  const r = row as Record<string, unknown>;
  return {
    id: base.id,
    title: base.title,
    party: base.party,
    documentType: base.documentType,
    status: base.status,
    riskLevel: base.riskLevel,
    endDate: base.endDate,
    effectiveDate: str(r.effective_date),
    noticeWindowDays: num(r.notice_window_days),
    jurisdiction: str(r.jurisdiction),
    pageCount: num(r.page_count) ?? 0,
    summary: str(r.summary) ?? str(r.summary_short),
    failureCategory: str(r.failure_category),
    clauses: clauses.flatMap((c) => {
      const item = toClause(c);
      return item ? [item] : [];
    }),
    dates: dates.flatMap((d) => {
      const item = toKeyDate(d);
      return item ? [item] : [];
    }),
  };
}

// Same copy as the web's FAILURE_CATEGORY_COPY (src/lib/ai/failure-categories.ts),
// minus the web-only "paste text" hint. Retry is a mutation and arrives later.
export const FAILURE_COPY: Record<string, { title: string; message: string }> = {
  unsupported_file: {
    title: "This file couldn't be read",
    message: "The uploaded file doesn't look like a valid PDF. Try re-exporting it and uploading again.",
  },
  storage_error: {
    title: "We couldn't retrieve the file",
    message: "Something went wrong reading the uploaded file. Try re-analyzing on the web app, or re-upload the document.",
  },
  extraction_timeout: {
    title: "This document took too long to read",
    message: "The PDF is unusually large or complex and timed out. Try a simplified file.",
  },
  no_text: {
    title: "No readable text found",
    message: "This looks like an image-only scan or a layout without readable text.",
  },
  provider_error: {
    title: "Analysis failed",
    message: "The analysis didn't match the expected contract format. This is usually temporary; try re-analyzing in a moment.",
  },
  stuck_timeout: {
    title: "Analysis didn't finish in time",
    message: "This document was still processing after several attempts and was stopped. Try re-analyzing.",
  },
  unknown: {
    title: "We couldn't read this contract",
    message: "An unexpected error stopped the analysis. The original file is safe and still in your library.",
  },
};
