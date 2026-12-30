import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";
import App from "../App";
import { fromPickerDate, todayUtc, toPickerDate } from "../src/reminders/dates";
import { PAST_HINT } from "../src/reminders/ReminderCard";
import { DATE_MOVED, TITLE_REQUIRED } from "../src/reminders/ReminderEditor";
import { FAILED_MESSAGE, PAST_MESSAGE } from "../src/reminders/useReminders";
import { LOAD_ERROR, READ_ONLY_MESSAGE, STALE_MESSAGE } from "../src/screens/RemindersScreen";
import { makeDetail, makeDoc, sourceReturning, testQueryClient } from "../test-utils/documents";
import { createFakeAuth, makeSession } from "../test-utils/fakeAuth";
import { makeReminder, remindersReturning } from "../test-utils/reminders";

jest.mock("react-native-safe-area-context", () => {
  const mock = jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock");
  return mock.default;
});

const originalUrl = process.env.EXPO_PUBLIC_API_URL;
const API = "https://staging.example.test/api/reminders/rem-1";
const inDays = (days: number) => todayUtc(new Date(Date.now() + days * 86_400_000));
const reply = (status: number, value: unknown) =>
  ({ status, ok: status < 400, text: async () => JSON.stringify(value) }) as Response;

let fetchMock: jest.SpyInstance;

beforeEach(async () => {
  await AsyncStorage.clear();
  process.env.EXPO_PUBLIC_API_URL = "https://staging.example.test";
  fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(reply(200, { ok: true }));
});
afterEach(() => {
  if (originalUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL;
  else process.env.EXPO_PUBLIC_API_URL = originalUrl;
  jest.restoreAllMocks();
});

async function openReminders(source: ReturnType<typeof remindersReturning>, fake = createFakeAuth(makeSession())) {
  await render(
    <App
      client={fake.client}
      documentsSource={sourceReturning([makeDoc()], makeDetail())}
      remindersSource={source}
      queryClient={testQueryClient()}
    />,
  );
  await fireEvent.press(await screen.findByRole("button", { name: /Reminders/ }));
  return fake;
}

const button = (name: string) => screen.getByRole("button", { name });

describe("reminders list", () => {
  it("groups reminders by status and offers only the actions the API allows", async () => {
    await openReminders(
      remindersReturning([
        makeReminder({ fireOn: inDays(3) }),
        makeReminder({ id: "rem-2", title: "Renewal check", status: "approved", fireOn: inDays(9) }),
        makeReminder({ id: "rem-3", title: "Old payment", status: "sent", fireOn: "2026-01-05" }),
      ]),
    );
    expect(await screen.findByText("Give notice")).toBeTruthy();
    expect(screen.getByText(/In 3 days/)).toBeTruthy();
    expect(screen.queryByText("Renewal check")).toBeNull();

    await fireEvent.press(screen.getByRole("tab", { name: "Approved, 1" }));
    expect(screen.getByText("Renewal check")).toBeTruthy();
    expect(button("Edit Renewal check")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Approve Renewal check" })).toBeNull();

    await fireEvent.press(screen.getByRole("tab", { name: "Sent, 1" }));
    expect(screen.getByText("Old payment")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit Old payment" })).toBeNull();
  });

  it("loads once on first open and again when the tab is reopened", async () => {
    const source = remindersReturning([]);
    await openReminders(source);
    expect(await screen.findByText("No suggestions right now.")).toBeTruthy();
    expect(source.list).toHaveBeenCalledTimes(1);

    source.list.mockResolvedValue([makeReminder()]); // an analysis finished meanwhile
    await fireEvent.press(screen.getByRole("button", { name: /Documents/ }));
    await fireEvent.press(screen.getByRole("button", { name: /Reminders/ }));
    expect(await screen.findByText("Give notice")).toBeTruthy();
  });

  it("shows an error with a retry, never an empty list, when loading fails", async () => {
    const source = remindersReturning([makeReminder()]);
    source.list.mockRejectedValueOnce(new Error("boom"));
    await openReminders(source);
    expect(await screen.findByText(LOAD_ERROR)).toBeTruthy();
    expect(screen.queryByText("No suggestions right now.")).toBeNull();
    await fireEvent.press(button("Try again"));
    expect(await screen.findByText("Give notice")).toBeTruthy();
  });

  it("opens the contract a reminder came from", async () => {
    await openReminders(remindersReturning([makeReminder()]));
    await fireEvent.press(await screen.findByRole("link", { name: "Open contract Apartment lease" }));
    expect(await screen.findByText("A twelve-month apartment lease.")).toBeTruthy();
  });

  it("is read-only in a build with no API origin", async () => {
    delete process.env.EXPO_PUBLIC_API_URL;
    await openReminders(remindersReturning([makeReminder()]));
    expect(await screen.findByText("Give notice")).toBeTruthy();
    expect(screen.getByText(READ_ONLY_MESSAGE)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Approve Give notice" })).toBeNull();
  });

  it("drops one account's reminders on sign-out", async () => {
    const source = remindersReturning([makeReminder()]);
    const fake = await openReminders(source);
    expect(await screen.findByText("Give notice")).toBeTruthy();
    await act(async () => fake.emit("SIGNED_OUT", null));

    source.list.mockImplementation(() => new Promise(() => {}));
    const other = makeSession();
    await act(async () => fake.emit("SIGNED_IN", { ...other, user: { ...other.user, id: "user-2" } }));
    await fireEvent.press(await screen.findByRole("button", { name: /Reminders/ }));
    expect(await screen.findByLabelText("Loading reminders")).toBeTruthy();
    expect(screen.queryByText("Give notice")).toBeNull();
  });
});

describe("approve and ignore", () => {
  it("approves through the API with the user's token and moves the reminder", async () => {
    const source = remindersReturning([makeReminder({ fireOn: inDays(3) })]);
    await openReminders(source);
    await screen.findByText("Give notice");
    source.list.mockResolvedValue([makeReminder({ fireOn: inDays(3), status: "approved" })]);
    await fireEvent.press(button("Approve Give notice"));

    expect(await screen.findByText("Reminder approved.")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(`${API}/approve`, expect.objectContaining({
      method: "POST",
      headers: expect.objectContaining({ Authorization: "Bearer access-token-1" }),
    }));
    expect(screen.queryByText("Give notice")).toBeNull();
    await fireEvent.press(screen.getByRole("tab", { name: "Approved, 1" }));
    expect(screen.getByText("Give notice")).toBeTruthy();
  });

  it("keeps the saved result when only the re-read afterwards fails", async () => {
    const source = remindersReturning([makeReminder({ fireOn: inDays(3) })]);
    await openReminders(source);
    await screen.findByText("Give notice");
    source.list.mockRejectedValue(new Error("offline"));
    await fireEvent.press(button("Approve Give notice"));
    expect(await screen.findByText(STALE_MESSAGE)).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Approved, 1" })).toBeTruthy();
  });

  it("asks before ignoring, then ignores through the API and removes the reminder", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const source = remindersReturning([makeReminder()]);
    await openReminders(source);
    await screen.findByText("Give notice");
    source.list.mockResolvedValue([]);
    await fireEvent.press(button("Ignore Give notice"));
    expect(alert).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();

    const choices = alert.mock.calls[0][2] ?? [];
    expect(choices.map(({ text, style }) => [text, style])).toEqual([
      ["Cancel", "cancel"],
      ["Ignore", "destructive"],
    ]);
    expect(choices[0].onPress).toBeUndefined();
    await act(async () => choices[1].onPress?.());
    expect(await screen.findByText("Reminder ignored.")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(API, expect.objectContaining({ method: "DELETE" }));
    expect(screen.queryByText("Give notice")).toBeNull();
  });

  it("does not offer to approve a reminder whose date has passed", async () => {
    await openReminders(remindersReturning([makeReminder({ fireOn: inDays(-2) })]));
    expect(await screen.findByText(PAST_HINT)).toBeTruthy();
    expect(button("Approve Give notice")).toBeDisabled();
    expect(button("Edit Give notice")).toBeEnabled();
  });

  it("explains REMINDER_PAST from the server and leaves the reminder suggested", async () => {
    fetchMock.mockResolvedValue(reply(409, { error: "raw", code: "REMINDER_PAST" }));
    await openReminders(remindersReturning([makeReminder({ fireOn: inDays(0) })]));
    await screen.findByText("Give notice");
    await fireEvent.press(button("Approve Give notice"));
    expect(await screen.findByText(PAST_MESSAGE)).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Suggested, 1" })).toBeTruthy();
  });

  it("re-reads after a lost reply, since the save may have landed", async () => {
    const source = remindersReturning([makeReminder({ fireOn: inDays(3) })]);
    await openReminders(source);
    await screen.findByText("Give notice");
    fetchMock.mockRejectedValue(new TypeError("Network request failed"));
    source.list.mockResolvedValue([makeReminder({ fireOn: inDays(3), status: "approved" })]);
    await fireEvent.press(button("Approve Give notice"));
    expect(await screen.findByText(FAILED_MESSAGE)).toBeTruthy();
    expect(await screen.findByRole("tab", { name: "Approved, 1" })).toBeTruthy();
  });
});

describe("edit", () => {
  it("sends only what changed, including the picked calendar day", async () => {
    await openReminders(remindersReturning([makeReminder({ fireOn: inDays(3) })]));
    await fireEvent.press(await screen.findByRole("button", { name: "Edit Give notice" }));
    await fireEvent.changeText(screen.getByLabelText("Title"), "  Give written notice ");
    const picked = inDays(10);
    await fireEvent(screen.getByTestId("reminder-date"), "change", {
      nativeEvent: { timestamp: toPickerDate(picked).getTime(), utcOffset: 0 },
    });
    await fireEvent.press(button("Save"));

    await waitFor(() => expect(screen.queryByRole("header", { name: "Edit reminder" })).toBeNull());
    const [url, init] = fetchMock.mock.calls[0];
    expect([url, init.method]).toEqual([API, "PATCH"]);
    expect(JSON.parse(init.body)).toEqual({ title: "Give written notice", fire_on: picked });
  });

  it("closes without a request when nothing changed, and requires a title", async () => {
    await openReminders(remindersReturning([makeReminder({ fireOn: inDays(3) })]));
    await fireEvent.press(await screen.findByRole("button", { name: "Edit Give notice" }));
    await fireEvent.changeText(screen.getByLabelText("Title"), "   ");
    await fireEvent.press(button("Save"));
    expect(screen.getByText(TITLE_REQUIRED)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Title"), "Give notice");
    await fireEvent.press(button("Save"));
    await waitFor(() => expect(screen.queryByRole("header", { name: "Edit reminder" })).toBeNull());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("moves a passed date to the day the picker shows", async () => {
    await openReminders(remindersReturning([makeReminder({ fireOn: inDays(-5) })]));
    await fireEvent.press(await screen.findByRole("button", { name: "Edit Give notice" }));
    expect(screen.getByText(DATE_MOVED)).toBeTruthy();
    await fireEvent.press(button("Save"));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      fire_on: fromPickerDate(toPickerDate(todayUtc())),
    });
  });

  it("keeps the editor and its text open when saving fails", async () => {
    fetchMock.mockResolvedValue(reply(500, { error: "raw database text" }));
    await openReminders(remindersReturning([makeReminder({ fireOn: inDays(3) })]));
    await fireEvent.press(await screen.findByRole("button", { name: "Edit Give notice" }));
    await fireEvent.changeText(screen.getByLabelText("Title"), "New title");
    await fireEvent.press(button("Save"));
    expect(await screen.findByText(FAILED_MESSAGE)).toBeTruthy();
    expect(screen.queryByText("raw database text")).toBeNull();
    expect(screen.getByLabelText("Title").props.value).toBe("New title");
  });
});
