// Subset of public.reminders the screen needs, plus the contract's title. The source
// quote is contract text and is deliberately not read here.
export const REMINDER_COLUMNS =
  "id,document_id,title,description,fire_on,reminder_type,status,documents(title)" as const;

// Ignored reminders are never listed, same as the web.
export const LISTED_STATUSES = ["suggested", "approved", "sent"] as const;
export type ReminderStatus = (typeof LISTED_STATUSES)[number];

export type ReminderItem = {
  id: string;
  documentId: string | null;
  documentTitle: string;
  title: string;
  description: string;
  /** `YYYY-MM-DD`. */
  fireOn: string;
  type: string;
  status: ReminderStatus;
};

const TYPES = ["Renewal", "Notice", "Payment", "Review"];
const str = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

// Defensive: a row without a usable id, date or status is skipped rather than crashing the list.
export function toReminderItem(row: unknown): ReminderItem | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  const id = str(r.id);
  const fireOn = str(r.fire_on).slice(0, 10);
  const status = LISTED_STATUSES.find((value) => value === r.status);
  if (!id || !status || !/^\d{4}-\d{2}-\d{2}$/.test(fireOn)) return null;
  const type = str(r.reminder_type).toLowerCase();
  return {
    id,
    documentId: str(r.document_id) || null,
    documentTitle: str((r.documents as { title?: unknown } | null | undefined)?.title) || "Untitled document",
    title: str(r.title) || "Untitled reminder",
    description: str(r.description),
    fireOn,
    type: TYPES.find((value) => value.toLowerCase() === type) ?? "Review",
    status,
  };
}
