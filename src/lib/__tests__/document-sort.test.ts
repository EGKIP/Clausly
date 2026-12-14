import { describe, expect, it } from "vitest";
import { compareByEndDate } from "@/lib/document-sort";

describe("compareByEndDate", () => {
  it("sorts by end date ascending with undated documents last", () => {
    const docs = [
      { id: "a", endsDate: "2027-12-31" },
      { id: "none1", endsDate: null },
      { id: "b", endsDate: "2027-01-05" },
      { id: "none2", endsDate: null },
      { id: "c", endsDate: "2026-03-01" },
      { id: "d", endsDate: "2028-02-01" },
    ];

    expect([...docs].sort(compareByEndDate).map((d) => d.id)).toEqual(["c", "b", "a", "d", "none1", "none2"]);
  });

  it("gives the same order regardless of input order", () => {
    const docs = [
      { id: "none", endsDate: null },
      { id: "late", endsDate: "2030-06-01" },
      { id: "early", endsDate: "2026-01-01" },
    ];

    expect([...docs].sort(compareByEndDate).map((d) => d.id)).toEqual(["early", "late", "none"]);
    expect([...docs].reverse().sort(compareByEndDate).map((d) => d.id)).toEqual(["early", "late", "none"]);
  });
});
