// Subset of public.documents the list needs. Mirrors the row type in
// @clausly/shared (packages/shared/src/database.ts); mobile does not import the
// shared package yet. Summary text and other large columns are deliberately not
// selected for the list.
export const LIST_COLUMNS =
  "id,title,party,document_type,status,risk_level,end_date,created_at,analysis_started_at" as const;

export type DocumentStatus = "pending" | "analyzing" | "ready" | "failed";
export type RiskLevel = "low" | "medium" | "high" | "needs_review";
export type DocumentType = "lease" | "auto" | "employment" | "service" | "nda" | "other";

export type DocumentListItem = {
  id: string;
  title: string;
  party: string | null;
  documentType: DocumentType;
  status: DocumentStatus;
  riskLevel: RiskLevel | null;
  /** `YYYY-MM-DD` or null. */
  endDate: string | null;
  createdAt: string;
  /** When the latest analysis attempt began; null before the first one. */
  analysisStartedAt: string | null;
};

const STATUSES: readonly string[] = ["pending", "analyzing", "ready", "failed"];
const RISKS: readonly string[] = ["low", "medium", "high", "needs_review"];
const TYPES: readonly string[] = ["lease", "auto", "employment", "service", "nda", "other"];

const str = (value: unknown): string | null => (typeof value === "string" ? value : null);

export const toRiskLevel = (value: unknown): RiskLevel | null =>
  typeof value === "string" && RISKS.includes(value) ? (value as RiskLevel) : null;

// Defensive: a malformed or unexpected row is skipped or normalised rather than
// crashing the list.
export function toListItem(row: unknown): DocumentListItem | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  const id = str(r.id);
  const title = str(r.title);
  if (!id || title === null) return null;
  const status = str(r.status);
  const type = str(r.document_type);
  return {
    id,
    title: title.trim() || "Untitled contract",
    party: str(r.party),
    documentType: (type && TYPES.includes(type) ? type : "other") as DocumentType,
    status: (status && STATUSES.includes(status) ? status : "pending") as DocumentStatus,
    riskLevel: toRiskLevel(r.risk_level),
    endDate: str(r.end_date),
    createdAt: str(r.created_at) ?? "",
    analysisStartedAt: str(r.analysis_started_at),
  };
}
