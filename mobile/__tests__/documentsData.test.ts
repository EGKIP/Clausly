import AsyncStorage from "@react-native-async-storage/async-storage";
import { clearDocumentsCache, readDocumentsCache, writeDocumentsCache } from "../src/documents/cache";
import { formatEndDate } from "../src/documents/format";
import { createSupabaseDocumentsSource } from "../src/documents/source";
import { LIST_COLUMNS, toListItem } from "../src/documents/types";
import { makeDoc } from "../test-utils/documents";


beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("toListItem", () => {
  const row = {
    id: "1",
    title: "Lease",
    party: "Landlord",
    document_type: "lease",
    status: "ready",
    risk_level: "medium",
    end_date: "2027-01-31",
    created_at: "2026-12-01T00:00:00Z",
    analysis_started_at: "2026-12-02T00:00:00Z",
  };

  it("maps a row", () => {
    expect(toListItem(row)).toEqual({
      id: "1",
      title: "Lease",
      party: "Landlord",
      documentType: "lease",
      status: "ready",
      riskLevel: "medium",
      endDate: "2027-01-31",
      createdAt: "2026-12-01T00:00:00Z",
      analysisStartedAt: "2026-12-02T00:00:00Z",
    });
  });

  it("normalises unexpected values instead of crashing", () => {
    expect(toListItem({ ...row, status: "weird", risk_level: "??", document_type: "x", title: "  " })).toMatchObject({
      status: "pending",
      riskLevel: null,
      documentType: "other",
      title: "Untitled contract",
    });
  });

  it("skips rows without an id or title", () => {
    expect(toListItem(null)).toBeNull();
    expect(toListItem({ title: "x" })).toBeNull();
    expect(toListItem({ id: "1" })).toBeNull();
  });
});

describe("createSupabaseDocumentsSource", () => {
  function fakeClient(result: { data: unknown; error: unknown }) {
    const calls: Record<string, unknown[]> = {};
    const chain: { select: jest.Mock; order: jest.Mock; limit: jest.Mock } = {
      select: jest.fn((cols: string) => ((calls.select = [cols]), chain)),
      order: jest.fn((col: string, opts: unknown) => ((calls.order = [col, opts]), chain)),
      limit: jest.fn(async (n: number) => ((calls.limit = [n]), result)),
    };
    const from = jest.fn((table: string) => ((calls.from = [table]), chain));
    return { client: { from } as never, calls };
  }

  it("reads only the list columns from documents, newest first, with no user filter or secrets", async () => {
    const { client, calls } = fakeClient({ data: [{ id: "1", title: "Lease" }], error: null });
    const items = await createSupabaseDocumentsSource(client).list();
    expect(calls.from).toEqual(["documents"]);
    expect(calls.select).toEqual([LIST_COLUMNS]);
    expect(calls.order).toEqual(["created_at", { ascending: false }]);
    expect(items).toHaveLength(1);
    expect(LIST_COLUMNS).not.toMatch(/summary|storage_path|file_name/);
  });

  it("throws a generic error without leaking the server message", async () => {
    const { client } = fakeClient({ data: null, error: { message: "permission denied for table documents" } });
    await expect(createSupabaseDocumentsSource(client).list()).rejects.toThrow("Could not load documents.");
  });
});

describe("documents cache", () => {
  it("round-trips per user", async () => {
    await writeDocumentsCache("u1", [makeDoc()]);
    expect(await readDocumentsCache("u1")).toEqual([makeDoc()]);
    expect(await readDocumentsCache("u2")).toBeNull();
  });

  it("treats a corrupt cache as empty", async () => {
    await AsyncStorage.setItem("clausly.documents.v1.u1", "{not json");
    expect(await readDocumentsCache("u1")).toBeNull();
  });

  it("clears only its own keys", async () => {
    await writeDocumentsCache("u1", [makeDoc()]);
    await writeDocumentsCache("u2", [makeDoc()]);
    await AsyncStorage.setItem("unrelated", "keep");
    await clearDocumentsCache();
    expect(await readDocumentsCache("u1")).toBeNull();
    expect(await readDocumentsCache("u2")).toBeNull();
    expect(await AsyncStorage.getItem("unrelated")).toBe("keep");
  });
});

describe("formatEndDate", () => {
  it("formats a calendar date without a timezone shift", () => {
    expect(formatEndDate("2027-06-30")).toBe("Jun 30, 2027");
    expect(formatEndDate("2027-01-01")).toBe("Jan 1, 2027");
  });
  it("returns null for missing or malformed dates", () => {
    expect(formatEndDate(null)).toBeNull();
    expect(formatEndDate("soon")).toBeNull();
  });
});
