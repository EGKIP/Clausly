import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import App from "../App";
import { readDocumentsCache, writeDocumentsCache } from "../src/documents/cache";
import { EMPTY_MESSAGE, ERROR_MESSAGE, STALE_MESSAGE } from "../src/screens/DocumentsScreen";
import { createFakeAuth, makeSession } from "../test-utils/fakeAuth";
import { makeDoc, sourceReturning, testQueryClient } from "../test-utils/documents";

jest.mock("react-native-safe-area-context", () => {
  const mock = jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock");
  return mock.default;
});

const USER = "user-1";

beforeEach(async () => {
  await AsyncStorage.clear();
});

async function renderApp(source: ReturnType<typeof sourceReturning>, fake = createFakeAuth(makeSession())) {
  await render(
    <App client={fake.client} documentsSource={source} queryClient={testQueryClient()} />,
  );
  return { fake };
}

describe("documents list", () => {
  it("shows a loading state, then the contracts", async () => {
    let release!: (items: ReturnType<typeof makeDoc>[]) => void;
    const source = {
      list: jest.fn(() => new Promise<ReturnType<typeof makeDoc>[]>((resolve) => (release = resolve))),
    };
    await renderApp(source as never);
    expect(await screen.findByLabelText("Loading documents")).toBeTruthy();
    await act(async () => release([makeDoc()]));
    expect(await screen.findByText("Apartment lease")).toBeTruthy();
    expect(screen.queryByLabelText("Loading documents")).toBeNull();
  });

  it("renders title, party, type, risk and end date", async () => {
    await renderApp(sourceReturning([makeDoc()]));
    expect(await screen.findByText("Apartment lease")).toBeTruthy();
    expect(screen.getByText("Maple Street Apartments · Lease")).toBeTruthy();
    expect(screen.getByText("Low risk")).toBeTruthy();
    expect(screen.getByText("Ends Jun 30, 2027")).toBeTruthy();
  });

  it("shows the real state for documents that are not ready, never a risk verdict", async () => {
    await renderApp(
      sourceReturning([
        makeDoc({ id: "a", title: "Analyzing one", status: "analyzing", riskLevel: null }),
        makeDoc({ id: "b", title: "Pending one", status: "pending", riskLevel: "high" }),
        makeDoc({ id: "c", title: "Failed one", status: "failed", riskLevel: null }),
        makeDoc({ id: "d", title: "Unrated one", status: "ready", riskLevel: null }),
        makeDoc({ id: "e", title: "Risky one", status: "ready", riskLevel: "high" }),
      ]),
    );
    await screen.findByText("Analyzing one");
    expect(screen.getAllByText("Analyzing")).toHaveLength(2);
    expect(screen.getByText("Needs attention")).toBeTruthy();
    expect(screen.getByText("Needs review")).toBeTruthy();
    expect(screen.getAllByText("High risk")).toHaveLength(1); // not on the pending one
  });

  it("shows an empty state", async () => {
    await renderApp(sourceReturning([]));
    expect(await screen.findByText(EMPTY_MESSAGE)).toBeTruthy();
  });

  it("shows an error with a retry when nothing is cached", async () => {
    const source = sourceReturning([makeDoc()]);
    source.list.mockRejectedValueOnce(new Error("boom"));
    await renderApp(source);
    expect(await screen.findByText(ERROR_MESSAGE)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Apartment lease")).toBeTruthy();
  });

  it("keeps the saved list visible, with a notice, when a refresh fails", async () => {
    await writeDocumentsCache(USER, [makeDoc({ title: "Saved lease" })]);
    const source = sourceReturning([]);
    source.list.mockRejectedValue(new Error("offline"));
    await renderApp(source);
    expect(await screen.findByText("Saved lease")).toBeTruthy();
    expect(await screen.findByText(STALE_MESSAGE)).toBeTruthy();
    expect(screen.queryByText(ERROR_MESSAGE)).toBeNull();
  });

  it("shows the saved list immediately while the fresh one loads, and updates it", async () => {
    await writeDocumentsCache(USER, [makeDoc({ title: "Saved lease" })]);
    let release!: (items: ReturnType<typeof makeDoc>[]) => void;
    const source = {
      list: jest.fn(() => new Promise<ReturnType<typeof makeDoc>[]>((resolve) => (release = resolve))),
    };
    await renderApp(source as never);
    expect(await screen.findByText("Saved lease")).toBeTruthy();
    await act(async () => release([makeDoc({ title: "Fresh lease" })]));
    expect(await screen.findByText("Fresh lease")).toBeTruthy();
    expect(screen.queryByText("Saved lease")).toBeNull();
    await waitFor(async () =>
      expect((await readDocumentsCache(USER))?.[0].title).toBe("Fresh lease"),
    );
  });

  it("never shows another account's saved list", async () => {
    await writeDocumentsCache("someone-else", [makeDoc({ title: "Not yours" })]);
    await renderApp(sourceReturning([makeDoc({ title: "Mine" })]));
    expect(await screen.findByText("Mine")).toBeTruthy();
    expect(screen.queryByText("Not yours")).toBeNull();
  });

  it("clears the saved list when the user signs out", async () => {
    const { fake } = await renderApp(sourceReturning([makeDoc()]));
    await screen.findByText("Apartment lease");
    await waitFor(async () => expect(await readDocumentsCache(USER)).not.toBeNull());

    await act(async () => fake.emit("SIGNED_OUT", null));

    expect(await screen.findByRole("header", { name: "Sign in" })).toBeTruthy();
    await waitFor(async () => expect(await readDocumentsCache(USER)).toBeNull());
  });

  it("does not recreate the saved list when a response lands after sign-out", async () => {
    let release!: (items: ReturnType<typeof makeDoc>[]) => void;
    const source = {
      list: jest.fn(() => new Promise<ReturnType<typeof makeDoc>[]>((resolve) => (release = resolve))),
    };
    const { fake } = await renderApp(source as never);
    await screen.findByLabelText("Loading documents"); // request is now in flight

    await act(async () => fake.emit("SIGNED_OUT", null));
    await screen.findByRole("header", { name: "Sign in" });
    await waitFor(async () => expect(await AsyncStorage.getAllKeys()).toEqual([]));

    // The slow response arrives after the erase.
    await act(async () => release([makeDoc({ title: "Late lease" })]));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(await AsyncStorage.getAllKeys()).toEqual([]); // still gone on disk
    expect(await readDocumentsCache(USER)).toBeNull();
    expect(screen.queryByText("Late lease")).toBeNull();
  });

  it("keeps the next account's saved list when it signs in while the previous cleanup is still running", async () => {
    // Hold the old account's erase open until released, to force the overlap.
    let releaseErase!: () => void;
    const eraseHeld = new Promise<void>((resolve) => (releaseErase = resolve));
    (AsyncStorage.multiRemove as jest.Mock).mockImplementationOnce(async (keys: string[]) => {
      await eraseHeld;
      for (const key of keys) await AsyncStorage.removeItem(key);
    });
    const fake = createFakeAuth(makeSession());
    fake.auth.signInWithPassword.mockResolvedValueOnce({
      data: {
        session: makeSession({ user: { id: "user-2", email: "second@example.test" } as never }),
        user: null,
      },
      error: null,
    });
    const source = {
      list: jest.fn(async () => [makeDoc({ id: "x", title: "Shared source lease" })]),
    };
    await renderApp(source as never, fake);
    await screen.findByText("Shared source lease");
    await waitFor(async () => expect(await AsyncStorage.getItem("clausly.documents.v1.user-1")).not.toBeNull());

    // Sign out, then immediately sign in as someone else.
    await act(async () => fake.emit("SIGNED_OUT", null));
    await screen.findByRole("header", { name: "Sign in" });
    await fireEvent.changeText(screen.getByLabelText("Email"), "second@example.test");
    await fireEvent.changeText(screen.getByLabelText("Password"), "pw-for-second");
    await fireEvent.press(screen.getByRole("button", { name: "Sign in" }));
    await screen.findByText("Shared source lease"); // the new session's list is not blocked by the erase
    await act(async () => releaseErase());

    await waitFor(async () => {
      const keys = await AsyncStorage.getAllKeys();
      expect(keys).toContain("clausly.documents.v1.user-2"); // the new session's cache survives
      expect(keys).not.toContain("clausly.documents.v1.user-1"); // the old one is gone
    });
  });
});
