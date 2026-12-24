import { fireEvent, render, screen } from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import App from "../App";
import { createSupabaseDocumentsSource } from "../src/documents/source";
import {
  ANALYZING_MESSAGE,
  DETAIL_ERROR,
  DETAIL_NOT_FOUND,
  NO_CLAUSES_MESSAGE,
} from "../src/screens/DocumentDetailScreen";
import { LEGAL_NOTICE } from "../src/components/LegalNotice";
import { createFakeAuth, makeSession } from "../test-utils/fakeAuth";
import { makeDetail, makeDoc, sourceReturning, testQueryClient } from "../test-utils/documents";

jest.mock("react-native-safe-area-context", () => {
  const mock = jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock");
  return mock.default;
});

beforeEach(async () => {
  await AsyncStorage.clear();
});

async function openDoc(source: ReturnType<typeof sourceReturning>) {
  const fake = createFakeAuth(makeSession());
  await render(<App client={fake.client} documentsSource={source} queryClient={testQueryClient()} />);
  await fireEvent.press(await screen.findByText("Apartment lease"));
}

describe("document detail", () => {
  it("shows summary, key dates, and clauses with source quote and page", async () => {
    await openDoc(sourceReturning([makeDoc()]));
    expect(await screen.findByText("A 12-month residential lease with automatic renewal.")).toBeTruthy();
    expect(screen.getByText("Notice deadline")).toBeTruthy();
    expect(screen.getByText("Apr 30, 2027")).toBeTruthy();
    expect(screen.getByText("Automatic renewal")).toBeTruthy();
    expect(screen.getByText(/High risk · Renewal · Page 4/)).toBeTruthy();
    expect(screen.getByText(/renews for successive terms/)).toBeTruthy();
    expect(screen.getByText(/Why it matters/)).toBeTruthy();
    expect(screen.getByText(LEGAL_NOTICE)).toBeTruthy();
  });

  it("goes back to the list", async () => {
    await openDoc(sourceReturning([makeDoc()]));
    await screen.findByText("Summary");
    await fireEvent.press(screen.getByLabelText("Back to documents"));
    expect(await screen.findByRole("header", { name: "Documents" })).toBeTruthy();
  });

  it("shows the category-specific message for a failed analysis, not a risk verdict", async () => {
    await openDoc(
      sourceReturning(
        [makeDoc()],
        makeDetail({ status: "failed", failureCategory: "no_text", riskLevel: "low", summary: null, clauses: [] }),
      ),
    );
    expect(await screen.findByText("No readable text found")).toBeTruthy();
    expect(screen.queryByText("Low risk")).toBeNull();
    expect(screen.queryByText("Clauses")).toBeNull();
    expect(screen.getByText(LEGAL_NOTICE)).toBeTruthy();
  });

  it("falls back to generic copy for an unknown failure category", async () => {
    await openDoc(sourceReturning([makeDoc()], makeDetail({ status: "failed", failureCategory: "weird" })));
    expect(await screen.findByText("We couldn't read this contract")).toBeTruthy();
  });

  it("shows a still-analyzing state", async () => {
    await openDoc(sourceReturning([makeDoc()], makeDetail({ status: "analyzing", clauses: [] })));
    expect(await screen.findByText(ANALYZING_MESSAGE)).toBeTruthy();
  });

  it("says so when a ready contract has no clauses", async () => {
    await openDoc(sourceReturning([makeDoc()], makeDetail({ clauses: [] })));
    expect(await screen.findByText(NO_CLAUSES_MESSAGE)).toBeTruthy();
  });

  it("shows a not-found state when the document is hidden or gone", async () => {
    await openDoc(sourceReturning([makeDoc()], null));
    expect(await screen.findByText(DETAIL_NOT_FOUND)).toBeTruthy();
  });

  it("shows an error with a working retry", async () => {
    const source = sourceReturning([makeDoc()]);
    source.get.mockRejectedValueOnce(new Error("boom"));
    await openDoc(source);
    expect(await screen.findByText(DETAIL_ERROR)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Try again"));
    expect(await screen.findByText("Summary")).toBeTruthy();
  });
});

describe("supabase detail source", () => {
  const chain = (result: { data: unknown; error: unknown }) => {
    const c: Record<string, unknown> = {};
    c.select = () => c;
    c.eq = () => c;
    c.order = () => Promise.resolve(result);
    c.maybeSingle = () => Promise.resolve(result);
    return c;
  };
  const clientFor = (tables: Record<string, { data: unknown; error: unknown }>) =>
    ({ from: (t: string) => chain(tables[t]) }) as never;

  it("reads document, clauses and dates and normalises them", async () => {
    const detail = await createSupabaseDocumentsSource(
      clientFor({
        documents: { data: { id: "d", title: "Lease", status: "ready", risk_level: "bogus", summary: "S", page_count: 3 }, error: null },
        clauses: { data: [{ id: "c", title: "T", risk_level: "nope", page_number: 2 }, { nope: 1 }], error: null },
        dates: { data: [{ id: "x", label: "L", date_value: "2027-01-02" }, { id: "y", label: "bad", date_value: "tomorrow" }], error: null },
      }),
    ).get("d");
    expect(detail?.riskLevel).toBeNull();
    expect(detail?.clauses).toHaveLength(1);
    expect(detail?.clauses[0].riskLevel).toBe("needs_review");
    expect(detail?.dates).toHaveLength(1);
  });

  it("returns null when RLS hides the row and throws a generic error on failure", async () => {
    const hidden = clientFor({ documents: { data: null, error: null }, clauses: { data: [], error: null }, dates: { data: [], error: null } });
    expect(await createSupabaseDocumentsSource(hidden).get("other")).toBeNull();
    const failing = clientFor({
      documents: { data: null, error: { message: "secret db detail" } },
      clauses: { data: [], error: null },
      dates: { data: [], error: null },
    });
    await expect(createSupabaseDocumentsSource(failing).get("d")).rejects.toThrow("Could not load this contract.");
  });
});
