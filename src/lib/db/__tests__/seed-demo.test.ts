import { describe, expect, it } from "vitest";
import { getDemoDocuments } from "../seed-demo";

describe("getDemoDocuments", () => {
  it.each(["2026-11-29T12:00:00Z", "2027-12-31T23:59:00Z", "2030-02-28T00:00:00Z"])(
    "keeps every reminder and key date in the future relative to %s",
    (iso) => {
      const now = new Date(iso);
      const today = iso.slice(0, 10);

      for (const demo of getDemoDocuments(now)) {
        expect(demo.reminder.fireOn >= today).toBe(true);
        expect(demo.effectiveDate < today).toBe(true);
        expect(demo.endDate === null || demo.endDate > demo.reminder.fireOn).toBe(true);
        for (const date of demo.dates) expect(date.date > today).toBe(true);
      }
    }
  );

  it("keeps the notice windows and term lengths the copy describes", () => {
    const [lease, policy, nda] = getDemoDocuments(new Date("2026-11-29T12:00:00Z"));
    const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;

    expect(days(lease.reminder.fireOn, lease.endDate!)).toBe(60);
    expect(days(lease.effectiveDate, lease.endDate!)).toBe(364);
    expect(days(policy.reminder.fireOn, policy.endDate!)).toBe(30);
    expect(days(policy.effectiveDate, policy.endDate!)).toBe(183);
    expect(days(nda.effectiveDate, nda.endDate!)).toBe(730);
    expect(lease.dates[0].sourceQuote).toBe(`The lease term ends ${new Date(lease.endDate!).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", day: "numeric", year: "numeric" })}.`);
  });
});
