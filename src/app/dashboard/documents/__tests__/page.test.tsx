import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ContractDoc } from "@/lib/mock-data";
import DocumentsPage from "../page";

function doc(id: string, endsDate: string | null): ContractDoc {
  return {
    id,
    title: `Doc ${id}`,
    party: "Party",
    type: "Lease",
    jurisdiction: "—",
    pages: 1,
    effective: "—",
    effectiveDate: null,
    ends: endsDate ?? "—",
    endsDate,
    risk: "Low",
    uploadedDaysAgo: 1,
    summary: "",
    tags: [],
    status: "ready",
  };
}

const documents = [
  doc("a", "2027-12-31"),
  doc("none1", null),
  doc("b", "2027-01-05"),
  doc("none2", null),
  doc("c", "2026-03-01"),
];

vi.mock("@/lib/hooks/use-documents", () => ({
  useDocuments: () => ({ documents, isLoading: false, error: null }),
}));

vi.mock("@/components/dashboard/document-card", () => ({
  DocumentCard: ({ doc }: { doc: ContractDoc }) => <div data-testid="doc">{doc.id}</div>,
  DocumentRow: ({ doc }: { doc: ContractDoc }) => <div data-testid="doc">{doc.id}</div>,
}));

describe("DocumentsPage sort", () => {
  it("'Ends soonest' orders by end date and puts undated documents last", () => {
    render(<DocumentsPage />);

    fireEvent.click(screen.getByRole("button", { name: /Sort: Recent/ }));
    fireEvent.click(screen.getByRole("button", { name: "Ends soonest" }));

    expect(screen.getAllByTestId("doc").map((node) => node.textContent)).toEqual(["c", "b", "a", "none1", "none2"]);
  });
});
