import { QueryClient } from "@tanstack/react-query";
import type { DocumentDetail } from "../src/documents/detail";
import type { DocumentsSource } from "../src/documents/source";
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
    analysisStartedAt: null,
    ...overrides,
  };
}

export function makeDetail(overrides: Partial<DocumentDetail> = {}): DocumentDetail {
  return {
    ...makeDoc(),
    jurisdiction: "Minnesota",
    pageCount: 12,
    monthlyValue: 1450,
    effectiveDate: "2026-07-01",
    noticeBy: "2027-05-01",
    summary: "A twelve-month apartment lease.",
    tags: ["Housing"],
    failureCategory: null,
    clauses: [
      {
        id: "clause-1",
        title: "Automatic renewal",
        category: "Renewal",
        riskLevel: "high",
        page: 3,
        sourceQuote: "This lease renews automatically.",
        plainEnglish: "It renews unless you give notice.",
        whyItMatters: "You could be locked in for another term.",
      },
    ],
    ...overrides,
  };
}

export function sourceReturning(
  items: DocumentListItem[],
  detail: DocumentDetail | null = null,
): DocumentsSource & { list: jest.Mock; get: jest.Mock } {
  return { list: jest.fn(async () => items), get: jest.fn(async () => detail) };
}

// No retries so error states settle immediately in tests.
export const testQueryClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
