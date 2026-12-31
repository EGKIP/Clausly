import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import App from "../App";
import { writeDocumentsCache } from "../src/documents/cache";
import {
  createSupabaseLiveStatusSource,
  nextPollMs,
  POLL_FAST_MS,
  POLL_SLOW_MS,
  PROCESSING_FRESH_MS,
  type LiveHandlers,
  type LiveStatusSource,
} from "../src/documents/liveStatus";
import type { DocumentDetail } from "../src/documents/detail";
import type { DocumentListItem } from "../src/documents/types";
import { DETAIL_ANALYZING } from "../src/screens/DocumentDetailScreen";
import { createFakeAuth, makeSession } from "../test-utils/fakeAuth";
import { makeDetail, makeDoc, testQueryClient } from "../test-utils/documents";

jest.mock("react-native-safe-area-context", () => {
  const mock = jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock");
  return mock.default;
});

beforeEach(async () => {
  await AsyncStorage.clear();
});

// A documents source whose rows the test changes between reads, like the server would.
function mutableSource(initial: DocumentListItem, detail: DocumentDetail | null = null) {
  const state = { item: initial, detail };
  return {
    state,
    list: jest.fn(async () => [state.item]),
    get: jest.fn(async () => state.detail),
  };
}

// A live source the test drives by hand.
function fakeLive() {
  const subs: { userId: string; handlers: LiveHandlers; unsubscribe: jest.Mock }[] = [];
  const source: LiveStatusSource = {
    subscribe: (userId, handlers) => {
      const unsubscribe = jest.fn();
      subs.push({ userId, handlers, unsubscribe });
      return unsubscribe;
    },
  };
  return { source, subs, latest: () => subs[subs.length - 1] };
}

const analyzing = makeDoc({ status: "analyzing", riskLevel: null });
const ready = makeDoc({ status: "ready", riskLevel: "high" });

async function renderApp(
  source: ReturnType<typeof mutableSource>,
  live: LiveStatusSource,
  fake = createFakeAuth(makeSession()),
) {
  await render(<App client={fake.client} documentsSource={source} liveStatus={live} queryClient={testQueryClient()} />);
  return fake;
}

describe("live analysis status", () => {
  it("updates the list when a push says a document changed, without a manual refresh", async () => {
    const source = mutableSource(analyzing);
    const live = fakeLive();
    await renderApp(source, live.source);
    expect(await screen.findByText("Analyzing")).toBeTruthy();
    expect(live.latest().userId).toBe("user-1");

    source.state.item = ready;
    await act(async () => live.latest().handlers.onChange({ id: "doc-1" }));
    expect(await screen.findByText("High risk")).toBeTruthy();
    expect(screen.queryByText("Analyzing")).toBeNull();
  });

  it("shows a failed analysis the same way", async () => {
    const source = mutableSource(analyzing);
    const live = fakeLive();
    await renderApp(source, live.source);
    await screen.findByText("Analyzing");
    source.state.item = makeDoc({ status: "failed", riskLevel: null });
    await act(async () => live.latest().handlers.onChange({ id: "doc-1" }));
    expect(await screen.findByText("Needs attention")).toBeTruthy();
  });

  it("fills in an open document when its analysis finishes", async () => {
    const source = mutableSource(analyzing, makeDetail({ status: "analyzing", riskLevel: null, summary: null, clauses: [] }));
    const live = fakeLive();
    await renderApp(source, live.source);
    await fireEvent.press(await screen.findByRole("button", { name: /^Apartment lease/ }));
    expect(await screen.findByText(DETAIL_ANALYZING)).toBeTruthy();

    source.state.item = ready;
    source.state.detail = makeDetail();
    await act(async () => live.latest().handlers.onChange({ id: "doc-1" }));
    expect(await screen.findByText("A twelve-month apartment lease.")).toBeTruthy();
    expect(screen.queryByText(DETAIL_ANALYZING)).toBeNull();
  });

  it("re-reads after a reconnect, since events sent while offline are lost", async () => {
    const source = mutableSource(analyzing);
    const live = fakeLive();
    await renderApp(source, live.source);
    await screen.findByText("Analyzing");

    await act(async () => live.latest().handlers.onState("disconnected"));
    source.state.item = ready; // finished while the socket was down
    expect(screen.queryByText("High risk")).toBeNull();
    await act(async () => live.latest().handlers.onState("connected"));
    expect(await screen.findByText("High risk")).toBeTruthy();
  });

  it("unsubscribes on sign-out and subscribes again, as the new user, on the next sign-in", async () => {
    const source = mutableSource(ready);
    const live = fakeLive();
    const fake = await renderApp(source, live.source);
    await screen.findByText("High risk");
    const first = live.latest();

    await act(async () => fake.emit("SIGNED_OUT", null));
    expect(await screen.findByRole("header", { name: "Sign in" })).toBeTruthy();
    expect(first.unsubscribe).toHaveBeenCalledTimes(1);

    await act(async () => fake.emit("SIGNED_IN", makeSession({ user: { id: "user-2", email: "b@example.test" } as never })));
    await screen.findByText("High risk");
    expect(live.latest().userId).toBe("user-2");
    expect(live.subs).toHaveLength(2);
  });

  it("drops the old account's channel when the signed-in user changes", async () => {
    const live = fakeLive();
    const fake = await renderApp(mutableSource(ready), live.source);
    await screen.findByText("High risk");
    const first = live.latest();

    await act(async () => fake.emit("SIGNED_IN", makeSession({ user: { id: "user-2", email: "b@example.test" } as never })));
    expect(first.unsubscribe).toHaveBeenCalledTimes(1);
    expect(live.latest().userId).toBe("user-2");
  });

  it("unsubscribes when the app unmounts", async () => {
    const live = fakeLive();
    await renderApp(mutableSource(ready), live.source);
    await screen.findByText("High risk");
    await screen.unmount();
    expect(live.latest().unsubscribe).toHaveBeenCalledTimes(1);
  });
});

describe("polling while a document is processing", () => {
  beforeEach(() => jest.useFakeTimers({ advanceTimers: true }));
  afterEach(async () => {
    // Unmount on the fake clock so no poll timer outlives the test.
    await screen.unmount();
    jest.useRealTimers();
  });

  it("re-reads on an interval while analyzing, then stops once it is ready", async () => {
    const source = mutableSource(makeDoc({ status: "analyzing", riskLevel: null, createdAt: new Date().toISOString() }));
    await renderApp(source, fakeLive().source);
    await screen.findByText("Analyzing");
    const afterFirstLoad = source.list.mock.calls.length;

    await act(async () => void (await jest.advanceTimersByTimeAsync(POLL_FAST_MS)));
    expect(source.list.mock.calls.length).toBe(afterFirstLoad + 1);

    source.state.item = ready;
    await act(async () => void (await jest.advanceTimersByTimeAsync(POLL_FAST_MS)));
    expect(await screen.findByText("High risk")).toBeTruthy();
    const settled = source.list.mock.calls.length;
    await act(async () => void (await jest.advanceTimersByTimeAsync(POLL_FAST_MS * 6)));
    expect(source.list.mock.calls.length).toBe(settled);
  });
  it("keeps retrying from the saved list when the first read after launch fails, and recovers without a push", async () => {
    const saved = makeDoc({ status: "analyzing", riskLevel: null, createdAt: new Date().toISOString() });
    await writeDocumentsCache("user-1", [saved]);
    const source = mutableSource(ready);
    let offline = true;
    source.list.mockImplementation(async () => {
      if (offline) throw new Error("offline");
      return [source.state.item];
    });
    await renderApp(source, fakeLive().source);
    expect(await screen.findByText("Analyzing")).toBeTruthy(); // the saved copy, read failed
    const failed = source.list.mock.calls.length;

    offline = false;
    await act(async () => void (await jest.advanceTimersByTimeAsync(POLL_FAST_MS)));
    expect(source.list.mock.calls.length).toBeGreaterThan(failed);
    expect(await screen.findByText("High risk")).toBeTruthy();
  });
});

describe("nextPollMs", () => {
  const now = Date.parse("2026-12-28T12:00:00Z");
  const row = (status: string, ageMs: number) => ({ status, createdAt: new Date(now - ageMs).toISOString() });

  it("is false when nothing is processing", () => {
    expect(nextPollMs([row("ready", 0), row("failed", 0)], now)).toBe(false);
    expect(nextPollMs([], now)).toBe(false);
    expect(nextPollMs(null, now)).toBe(false);
  });
  it("is fast for a recent pending or analyzing document", () => {
    expect(nextPollMs([row("pending", 1000)], now)).toBe(POLL_FAST_MS);
    expect(nextPollMs([row("ready", 0), row("analyzing", 60_000)], now)).toBe(POLL_FAST_MS);
  });
  it("slows down for a document stuck in processing, but a fresh one still wins", () => {
    expect(nextPollMs([row("analyzing", PROCESSING_FRESH_MS + 1)], now)).toBe(POLL_SLOW_MS);
    expect(nextPollMs([row("analyzing", PROCESSING_FRESH_MS + 1), row("pending", 1000)], now)).toBe(POLL_FAST_MS);
  });
  it("ages a re-analyzed contract from its latest attempt, not its upload", () => {
    const old = row("analyzing", 30 * 24 * 60 * 60_000);
    const startedAgo = (ms: number) => ({ ...old, analysisStartedAt: new Date(now - ms).toISOString() });
    expect(nextPollMs([startedAgo(1000)], now)).toBe(POLL_FAST_MS);
    expect(nextPollMs([startedAgo(PROCESSING_FRESH_MS + 1)], now)).toBe(POLL_SLOW_MS);
    expect(nextPollMs([{ ...old, analysisStartedAt: null }], now)).toBe(POLL_SLOW_MS);
  });
});

describe("createSupabaseLiveStatusSource", () => {
  function fakeClient() {
    const calls: { filters: unknown[]; callback?: (payload: unknown) => void; status?: (s: string) => void; name?: string } = { filters: [] };
    const channel: { on: jest.Mock; subscribe: jest.Mock } = {
      on: jest.fn((_type: string, filter: unknown, callback: (payload: unknown) => void) => {
        calls.filters.push(filter);
        calls.callback = callback;
        return channel;
      }),
      subscribe: jest.fn((status: (s: string) => void) => {
        calls.status = status;
        return channel;
      }),
    };
    const client = {
      channel: jest.fn((name: string): typeof channel => {
        calls.name = name;
        return channel;
      }),
      removeChannel: jest.fn(async () => "ok"),
    };
    return { client, channel, calls };
  }

  it("listens only to the user's documents rows and reports changes and connection state", () => {
    const { client, calls } = fakeClient();
    const onChange = jest.fn();
    const onState = jest.fn();
    createSupabaseLiveStatusSource(client as never).subscribe("user-1", { onChange, onState });

    expect(calls.name).toBe("documents-status:user-1");
    // No "*" and no DELETE: Realtime does not apply RLS to delete events.
    const own = { schema: "public", table: "documents", filter: "user_id=eq.user-1" };
    expect(calls.filters).toEqual([
      { event: "INSERT", ...own },
      { event: "UPDATE", ...own },
    ]);

    calls.callback?.({ new: { id: "doc-9", status: "ready" }, old: {} });
    expect(onChange).toHaveBeenLastCalledWith({ id: "doc-9" });
    calls.callback?.({ new: {}, old: {} });
    expect(onChange).toHaveBeenLastCalledWith({ id: null });

    calls.status?.("SUBSCRIBED");
    expect(onState).toHaveBeenLastCalledWith("connected");
    for (const status of ["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"]) {
      calls.status?.(status);
      expect(onState).toHaveBeenLastCalledWith("disconnected");
    }
  });

  it("removes the channel when unsubscribed", () => {
    const { client, channel } = fakeClient();
    const unsubscribe = createSupabaseLiveStatusSource(client as never).subscribe("user-1", {
      onChange: jest.fn(),
      onState: jest.fn(),
    });
    expect(client.removeChannel).not.toHaveBeenCalled();
    unsubscribe();
    expect(client.removeChannel).toHaveBeenCalledWith(channel);
  });
});
