import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Clause } from "@/lib/mock-clauses";
import { ClausesPanel } from "../document-view";

const clause: Clause = {
  id: "clause-1",
  docId: "doc-1",
  title: "Automatic renewal",
  category: "Renewal",
  risk: "High",
  page: 3,
  quote: "This lease renews automatically.",
  plainEnglish: "It renews unless you give notice.",
  whyItMatters: "You could be locked in for another term.",
};

describe("ClausesPanel", () => {
  afterEach(cleanup);

  it("shows an empty state instead of crashing when a ready document has no clauses", () => {
    render(<ClausesPanel docId="doc-1" clauses={[]} onSelect={vi.fn()} />);
    expect(screen.getByText(/No clauses were extracted/)).toBeTruthy();
  });

  it("falls back to the first clause when the active id is unknown", () => {
    render(<ClausesPanel docId="doc-1" clauses={[clause]} active="gone" onSelect={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Automatic renewal" })).toBeTruthy();
  });
});
