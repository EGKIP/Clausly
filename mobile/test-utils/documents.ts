import { QueryClient } from "@tanstack/react-query";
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
    ...overrides,
  };
}

export function sourceReturning(items: DocumentListItem[]): DocumentsSource & { list: jest.Mock } {
  return { list: jest.fn(async () => items) };
}

// No retries so error states settle immediately in tests.
export const testQueryClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
