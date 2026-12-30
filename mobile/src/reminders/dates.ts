// Reminder dates are calendar days. The API decides "already passed" by the UTC day
// (src/app/api/reminders/[id]/route.ts), so the app uses the same day to agree with it.
export const todayUtc = (now: Date = new Date()): string => now.toISOString().slice(0, 10);

export const isPast = (fireOn: string, now?: Date): boolean => fireOn < todayUtc(now);

// The native picker works in the device's timezone: convert by calendar fields, never
// through a UTC timestamp, or the day shifts for anyone away from UTC.
export function toPickerDate(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date);
}

export function fromPickerDate(value: Date): string {
  const pad = (part: number, length = 2) => String(part).padStart(length, "0");
  return `${pad(value.getFullYear(), 4)}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}
