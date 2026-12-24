import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import App from "../App";
import type { DocumentDetail } from "../src/documents/detail";
import { FAILURE_NEXT_STEP } from "../src/documents/failure";
import {
  DETAIL_ANALYZING,
  DETAIL_DISCLAIMER,
  DETAIL_ERROR,
  DETAIL_MISSING,
  DETAIL_STALE,
} from "../src/screens/DocumentDetailScreen";
import { createFakeAuth, makeSession } from "../test-utils/fakeAuth";
import { makeDetail, makeDoc, sourceReturning, testQueryClient } from "../test-utils/documents";

jest.mock("react-native-safe-area-context", () => {
  const mock = jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock");
  return mock.default;
});

beforeEach(async () => {
  await AsyncStorage.clear();
});

async function openDetail(source: ReturnType<typeof sourceReturning>) {
  const fake = createFakeAuth(makeSession());
  await render(<App client={fake.client} documentsSource={source} queryClient={testQueryClient()} />);
  await fireEvent.press(await screen.findByRole("button", { name: /^Apartment lease/ }));
  return fake;
}

const open = (detail: DocumentDetail | null) => openDetail(sourceReturning([makeDoc()], detail));

describe("document detail", () => {
  it("opens from the list and shows the summary, facts, dates and disclaimers", async () => {
    const source = sourceReturning([makeDoc()], makeDetail());
    await openDetail(source);
    expect(await screen.findByText("A twelve-month apartment lease.")).toBeTruthy();
    expect(source.get).toHaveBeenCalledWith("doc-1");
    expect(
      screen.getByText("Maple Street Apartments · Lease · Minnesota · 12 pages · $1,450 / mo"),
    ).toBeTruthy();
    expect(screen.getByText("Jul 1, 2026")).toBeTruthy();
    expect(screen.getByText("May 1, 2027")).toBeTruthy();
    expect(screen.getByText("Jun 30, 2027")).toBeTruthy();
    expect(screen.getByText(DETAIL_DISCLAIMER)).toBeTruthy();
  });

  it("expands a clause to its source quote, page and explanation", async () => {
    await open(makeDetail());
    const clause = await screen.findByRole("button", { name: "Automatic renewal, Renewal · Page 3, High risk" });
    expect(screen.queryByText(/This lease renews automatically/)).toBeNull();
    await fireEvent.press(clause);
    expect(screen.getByText("“This lease renews automatically.”")).toBeTruthy();
    expect(screen.getByText("Source quote, page 3")).toBeTruthy();
    expect(screen.getByText("It renews unless you give notice.")).toBeTruthy();
    expect(screen.getByText("You could be locked in for another term.")).toBeTruthy();
  });

  it("handles a ready contract with no summary, dates or clauses", async () => {
    await open(
      makeDetail({ summary: null, effectiveDate: null, noticeBy: null, endDate: null, clauses: [] }),
    );
    expect(await screen.findByText("No summary is available for this contract.")).toBeTruthy();
    expect(screen.getByText("No key dates were found.")).toBeTruthy();
    expect(screen.getByText(/No clauses were extracted/)).toBeTruthy();
  });

  it("explains a failed analysis and shows no analysis sections", async () => {
    await open(makeDetail({ status: "failed", failureCategory: "no_text", riskLevel: "high" }));
    expect(await screen.findByText("No readable text found")).toBeTruthy();
    expect(screen.getByText(FAILURE_NEXT_STEP)).toBeTruthy();
    expect(screen.queryByText("Summary")).toBeNull();
    expect(screen.queryByText("High risk")).toBeNull();
  });

  it("falls back to generic copy for an unknown failure category", async () => {
    await open(makeDetail({ status: "failed", failureCategory: "constructor" }));
    expect(await screen.findByText("We couldn't read this contract")).toBeTruthy();
  });

  it("shows progress, not results, while analysis is running", async () => {
    await open(makeDetail({ status: "analyzing" }));
    expect(await screen.findByText(DETAIL_ANALYZING)).toBeTruthy();
    expect(screen.queryByText("Clauses")).toBeNull();
  });

  it("says so when the contract no longer exists", async () => {
    await open(null);
    expect(await screen.findByText(DETAIL_MISSING)).toBeTruthy();
  });

  it("shows an error with a retry", async () => {
    const source = sourceReturning([makeDoc()], makeDetail());
    source.get.mockRejectedValueOnce(new Error("offline"));
    await openDetail(source);
    expect(await screen.findByText(DETAIL_ERROR)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("A twelve-month apartment lease.")).toBeTruthy();
  });

  it("keeps the loaded contract visible, with a notice, when a refresh fails", async () => {
    const source = sourceReturning([makeDoc()], makeDetail());
    const queryClient = testQueryClient();
    await render(
      <App client={createFakeAuth(makeSession()).client} documentsSource={source} queryClient={queryClient} />,
    );
    await fireEvent.press(await screen.findByRole("button", { name: /^Apartment lease/ }));
    await screen.findByText("A twelve-month apartment lease.");
    source.get.mockRejectedValue(new Error("offline"));
    await act(async () => queryClient.refetchQueries({ queryKey: ["document"] }));
    expect(await screen.findByText(DETAIL_STALE)).toBeTruthy();
    expect(screen.getByText("A twelve-month apartment lease.")).toBeTruthy();
  });

  it("never writes contract text to disk, and drops it on sign-out", async () => {
    const fake = await open(makeDetail());
    await screen.findByText("A twelve-month apartment lease.");
    await waitFor(async () => expect(await AsyncStorage.getAllKeys()).toHaveLength(1)); // the list cache
    const [key] = await AsyncStorage.getAllKeys();
    expect(await AsyncStorage.getItem(key)).not.toMatch(/twelve-month|renews automatically/);
    await act(async () => fake.emit("SIGNED_OUT", null));
    expect(await screen.findByRole("header", { name: "Sign in" })).toBeTruthy();
    expect(screen.queryByText("A twelve-month apartment lease.")).toBeNull();
  });
});
