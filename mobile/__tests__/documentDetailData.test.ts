import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CLAUSE_CATEGORIES,
  CLAUSE_COLUMNS,
  daysBefore,
  DETAIL_COLUMNS,
  toClauseItem,
  toDocumentDetail,
} from "../src/documents/detail";
import { failureCopy } from "../src/documents/failure";
import { formatDayCount } from "../src/documents/format";
import { createSupabaseDocumentsSource } from "../src/documents/source";

const row = {
  id: "1",
  title: "Lease",
  party: "Landlord",
  document_type: "lease",
  status: "ready",
  risk_level: "medium",
  end_date: "2027-03-31",
  created_at: "2026-12-01T00:00:00Z",
  jurisdiction: "Minnesota",
  page_count: 4,
  monthly_value: "1450.50",
  effective_date: "2026-04-01",
  notice_window_days: 60,
  summary_short: "Short",
  summary: "Long",
  tags: ["Housing", 7],
  failure_category: null,
};

describe("toDocumentDetail", () => {
  it("maps a row and derives the notice deadline", () => {
    expect(toDocumentDetail(row, [])).toMatchObject({
      title: "Lease",
      monthlyValue: 1450.5,
      pageCount: 4,
      noticeBy: "2027-01-30",
      summary: "Long",
      tags: ["Housing"],
      clauses: [],
    });
  });

  it("falls back to the short summary and has no notice deadline without an end date", () => {
    expect(toDocumentDetail({ ...row, summary: null, end_date: null }, [])).toMatchObject({
      summary: "Short",
      noticeBy: null,
    });
  });

  it("normalises an odd clause and skips one without an id", () => {
    expect(toClauseItem({ id: "c", risk_level: "??", page_number: 0 })).toMatchObject({
      title: "Untitled clause",
      riskLevel: "needs_review",
      page: null,
    });
    expect(toClauseItem({ title: "x" })).toBeNull();
  });
});

describe("clause category", () => {
  it("matches the web: known values in any case, anything else is Term", () => {
    expect(toClauseItem({ id: "c", category: "privacy" })?.category).toBe("Privacy");
    expect(toClauseItem({ id: "c", category: "Pets" })?.category).toBe("Term");
    expect(toClauseItem({ id: "c", category: null })?.category).toBe("Term");
  });

  it("uses the web's category list", () => {
    const web = readFileSync(join(__dirname, "../../src/lib/db/adapters.ts"), "utf8");
    const list = /function normalizeClauseCategory[\s\S]*?= \[([\s\S]*?)\];/.exec(web)?.[1] ?? "";
    expect([...list.matchAll(/"([^"]+)"/g)].map((match) => match[1])).toEqual([...CLAUSE_CATEGORIES]);
  });
});

describe("dates", () => {
  it("subtracts calendar days across months and DST changes", () => {
    expect(daysBefore("2027-03-15", 1)).toBe("2027-03-14");
    expect(daysBefore("2028-03-01", 1)).toBe("2028-02-29");
    expect(daysBefore("nope", 1)).toBeNull();
  });

  it("words the day count", () => {
    const now = new Date(2026, 11, 24, 23, 30);
    expect(formatDayCount("2026-12-24", now)).toBe("Today");
    expect(formatDayCount("2026-12-25", now)).toBe("In 1 day");
    expect(formatDayCount("2026-12-20", now)).toBe("4 days ago");
    expect(formatDayCount("bad", now)).toBeNull();
  });
});

describe("failure copy", () => {
  it("has the web's title for every web failure category", () => {
    const web = readFileSync(join(__dirname, "../../src/lib/ai/failure-categories.ts"), "utf8");
    const entries = [...web.matchAll(/^ {2}(\w+): \{\s+title: "([^"]+)"/gm)];
    expect(entries.length).toBeGreaterThanOrEqual(7);
    for (const [, category, title] of entries) expect(failureCopy(category).title).toBe(title);
  });
});

describe("source.get", () => {
  function fakeClient(document: unknown, clauses: unknown = { data: [], error: null }) {
    const maybeSingle = jest.fn(async () => document);
    const order = jest.fn(async () => clauses);
    const documentEq = jest.fn(() => ({ maybeSingle }));
    const clauseEq = jest.fn(() => ({ order }));
    const select = { documents: jest.fn(() => ({ eq: documentEq })), clauses: jest.fn(() => ({ eq: clauseEq })) };
    const from = jest.fn((table: "documents" | "clauses") => ({ select: select[table] }));
    return { source: createSupabaseDocumentsSource({ from } as never), from, select, documentEq, clauseEq };
  }

  it("reads one document and its clauses with only the columns it shows", async () => {
    const fake = fakeClient({ data: row, error: null }, { data: [{ id: "c", title: "Rent" }], error: null });
    expect((await fake.source.get("1"))?.clauses).toHaveLength(1);
    expect(fake.select.documents).toHaveBeenCalledWith(DETAIL_COLUMNS);
    expect(fake.select.clauses).toHaveBeenCalledWith(CLAUSE_COLUMNS);
    expect(fake.documentEq).toHaveBeenCalledWith("id", "1");
    expect(fake.clauseEq).toHaveBeenCalledWith("document_id", "1");
    expect(DETAIL_COLUMNS).not.toMatch(/storage_path|file_name|error_message/);
  });

  it("does not read clauses until analysis is done", async () => {
    const fake = fakeClient({ data: { ...row, status: "failed" }, error: null });
    expect((await fake.source.get("1"))?.status).toBe("failed");
    expect(fake.from).toHaveBeenCalledTimes(1);
  });

  it("returns null for a missing document", async () => {
    expect(await fakeClient({ data: null, error: null }).source.get("1")).toBeNull();
  });

  it("throws generic errors, including when only the clauses fail", async () => {
    const denied = { data: null, error: { message: "permission denied" } };
    await expect(fakeClient(denied).source.get("1")).rejects.toThrow("Could not load the document.");
    await expect(fakeClient({ data: row, error: null }, denied).source.get("1")).rejects.toThrow(
      "Could not load the document.",
    );
  });
});
