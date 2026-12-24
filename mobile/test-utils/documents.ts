import { QueryClient } from "@tanstack/react-query";
import type { DocumentsSource } from "../src/documents/source";
import type { DocumentDetail } from "../src/documents/detail";
import type { DocumentListItem } from "../src/documents/types";

export function makeDoc(overrides: Partial<DocumentListItem> = {}): DocumentListItem {
  return {
    id: "doc-1",
    title: "Apartment lease",
    party: "Maple Street Apartments",
    documentType: "lease",
    status: "ready",
    riskLevel: "low",
    endDate: "2027-06-30",
    createdAt: "2026-12-01T10:00:00Z",
    ...overrides,
  };
}

export function makeDetail(overrides: Partial<DocumentDetail> = {}): DocumentDetail {
  return {
    id: "doc-1",
    title: "Apartment lease",
    party: "Maple Street Apartments",
    documentType: "lease",
    status: "ready",
    riskLevel: "medium",
    endDate: "2027-06-30",
    effectiveDate: "2026-07-01",
    noticeWindowDays: 60,
    jurisdiction: "Iowa",
    pageCount: 12,
    summary: "A 12-month residential lease with automatic renewal.",
    failureCategory: null,
    clauses: [
      {
        id: "c1",
        title: "Automatic renewal",
        category: "Renewal",
        riskLevel: "high",
        pageNumber: 4,
        sourceQuote: "This lease renews for successive terms unless notice is given.",
        plainEnglish: "The lease renews on its own unless you give notice.",
        whyItMatters: "Missing the window locks you in for another term.",
      },
    ],
    dates: [{ id: "d1", label: "Notice deadline", dateValue: "2027-04-30", kind: "notice", description: null }],
    ...overrides,
  };
}

export function sourceReturning(
  items: DocumentListItem[],
  detail: DocumentDetail | null = makeDetail(),
): DocumentsSource & { list: jest.Mock; get: jest.Mock } {
  return { list: jest.fn(async () => items), get: jest.fn(async () => detail) };
}

// No retries so error states settle immediately in tests.
export const testQueryClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
