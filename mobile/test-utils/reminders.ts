import type { ReminderItem } from "../src/reminders/types";
import type { RemindersSource } from "../src/reminders/source";

export function makeReminder(overrides: Partial<ReminderItem> = {}): ReminderItem {
  return {
    id: "rem-1",
    documentId: "doc-1",
    documentTitle: "Apartment lease",
    title: "Give notice",
    description: "Tell the landlord you are leaving.",
    fireOn: "2027-05-01",
    type: "Notice",
    status: "suggested",
    ...overrides,
  };
}

export function remindersReturning(items: ReminderItem[]): RemindersSource & { list: jest.Mock } {
  return { list: jest.fn(async () => items) };
}
