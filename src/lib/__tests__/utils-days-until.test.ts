import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { daysUntil } from "@/lib/utils";

// The countdown must count calendar days in the viewer's timezone. The old version
// parsed "2026-12-08" as UTC midnight, so outside UTC it was off by one depending on
// the time of day. "Now" is built from local components so each case means the same
// local wall-clock time in every zone.
describe.each(["America/New_York", "Asia/Tokyo", "UTC"])("daysUntil in %s", (zone) => {
  const originalTz = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = zone;
  });
  afterAll(() => {
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("counts a date-only string as that local calendar day late in the evening", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 7, 23, 30));
    expect(daysUntil("2026-12-08")).toBe(1);
    expect(daysUntil("2026-12-07")).toBe(0);
    expect(daysUntil("2026-12-06")).toBe(-1);
  });

  it("counts a date-only string as that local calendar day early in the morning", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 8, 0, 30));
    expect(daysUntil("2026-12-08")).toBe(0);
    expect(daysUntil("2026-12-09")).toBe(1);
  });

  it("stays a whole number across a daylight-saving change", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 2, 1, 12, 0));
    expect(daysUntil("2026-04-01")).toBe(31);
    expect(daysUntil("2026-11-15")).toBe(259);
  });

  it("accepts a Date", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 7, 9, 0));
    expect(daysUntil(new Date(2026, 11, 10, 22, 0))).toBe(3);
  });
});
