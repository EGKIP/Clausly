import { ApiError } from "@clausly/shared";
import { fromPickerDate, isPast, toPickerDate } from "../src/reminders/dates";
import { createSupabaseRemindersSource } from "../src/reminders/source";
import { toReminderItem } from "../src/reminders/types";
import {
  CHANGED_MESSAGE,
  FAILED_MESSAGE,
  PAST_MESSAGE,
  reminderErrorMessage,
  SESSION_MESSAGE,
} from "../src/reminders/useReminders";

const row = {
  id: "rem-1",
  document_id: "doc-1",
  title: "Give notice",
  description: "Tell the landlord.",
  fire_on: "2027-05-01",
  reminder_type: "notice",
  status: "suggested",
  documents: { title: "Apartment lease" },
};

describe("reminder rows", () => {
  it("maps a row and its contract title", () => {
    expect(toReminderItem(row)).toEqual({
      id: "rem-1",
      documentId: "doc-1",
      documentTitle: "Apartment lease",
      title: "Give notice",
      description: "Tell the landlord.",
      fireOn: "2027-05-01",
      type: "Notice",
      status: "suggested",
    });
  });

  it("skips ignored and malformed rows, and survives a missing contract", () => {
    expect(toReminderItem({ ...row, status: "ignored" })).toBeNull();
    expect(toReminderItem({ ...row, fire_on: null })).toBeNull();
    expect(toReminderItem(null)).toBeNull();
    expect(toReminderItem({ ...row, documents: null, document_id: null, reminder_type: "??" })).toMatchObject({
      documentId: null,
      documentTitle: "Untitled document",
      type: "Review",
    });
  });
});

describe("supabase source", () => {
  function clientReturning(result: { data: unknown; error: unknown }) {
    const chain = { select: jest.fn(), in: jest.fn(), order: jest.fn(async () => result) };
    chain.select.mockReturnValue(chain);
    chain.in.mockReturnValue(chain);
    return { chain, client: { from: jest.fn(() => chain) } };
  }

  it("reads only the listed statuses and never the source quote", async () => {
    const { chain, client } = clientReturning({ data: [row], error: null });
    const items = await createSupabaseRemindersSource(client as never).list();
    expect(items).toHaveLength(1);
    expect(client.from).toHaveBeenCalledWith("reminders");
    expect(chain.in).toHaveBeenCalledWith("status", ["suggested", "approved", "sent"]);
    expect(chain.select.mock.calls[0][0]).not.toMatch(/source_quote|\*/);
  });

  it("does not pass on the raw database error", async () => {
    const { client } = clientReturning({ data: null, error: { message: "secret detail" } });
    await expect(createSupabaseRemindersSource(client as never).list()).rejects.toThrow("Could not load reminders.");
  });
});

describe("dates", () => {
  it("round-trips a calendar day through the picker in the device's timezone", () => {
    for (const day of ["2027-01-01", "2027-03-14", "2027-11-07", "2028-02-29"]) {
      expect(fromPickerDate(toPickerDate(day))).toBe(day);
    }
  });

  it("decides 'passed' by the UTC day, like the API", () => {
    const now = new Date("2027-05-01T23:30:00Z");
    expect(isPast("2027-04-30", now)).toBe(true);
    expect(isPast("2027-05-01", now)).toBe(false);
    expect(isPast("2027-05-01", new Date("2027-05-02T00:30:00Z"))).toBe(true);
  });
});

describe("error messages", () => {
  it.each([
    [409, "REMINDER_PAST", PAST_MESSAGE],
    [409, "REMINDER_CHANGED", CHANGED_MESSAGE],
    [409, undefined, CHANGED_MESSAGE],
    [404, undefined, CHANGED_MESSAGE],
    [401, undefined, SESSION_MESSAGE],
    [500, undefined, FAILED_MESSAGE],
  ])("maps %s %s to fixed wording", (status, code, message) => {
    expect(reminderErrorMessage(new ApiError(status, { error: "raw server text", code }))).toBe(message);
  });

  it("treats a network failure as a failed save", () => {
    expect(reminderErrorMessage(new TypeError("Network request failed"))).toBe(FAILED_MESSAGE);
  });
});
