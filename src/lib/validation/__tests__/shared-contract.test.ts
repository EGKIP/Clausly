import * as shared from "@clausly/shared";
import { describe, expect, it } from "vitest";
import { reminderOffsetSchema as aiReminderOffsetSchema } from "@/lib/ai/schema";
import * as validation from "@/lib/validation";

// The web routes must validate with the exact schema objects from
// @clausly/shared, so web and mobile cannot drift apart.
describe("web validation re-exports the shared contract", () => {
  it("uses the shared schema objects, not copies", () => {
    expect(validation.reminderCreateSchema).toBe(shared.reminderCreateSchema);
    expect(validation.reminderPatchSchema).toBe(shared.reminderPatchSchema);
    expect(validation.notificationPreferencesSchema).toBe(shared.notificationPreferencesSchema);
    expect(validation.documentTypeSchema).toBe(shared.documentTypeSchema);
    expect(validation.iso8601DateSchema).toBe(shared.iso8601DateSchema);
    expect(validation.validationIssues).toBe(shared.validationIssues);
    expect(aiReminderOffsetSchema).toBe(shared.reminderOffsetSchema);
  });

  it("re-exports every shared schema", () => {
    const schemaNames = Object.keys(shared).filter((name) => name.endsWith("Schema"));
    expect(schemaNames.length).toBeGreaterThan(0);
    for (const name of schemaNames) {
      expect(validation).toHaveProperty(name);
    }
  });
});
