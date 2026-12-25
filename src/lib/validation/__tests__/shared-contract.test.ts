import * as shared from "@clausly/shared";
import { describe, expect, it } from "vitest";
import { reminderOffsetSchema as aiReminderOffsetSchema } from "@/lib/ai/schema";
import * as reminderValidation from "@/lib/reminders/validation";
import * as validation from "@/lib/validation";

// The web routes must validate with the exact schema objects from
// @clausly/shared, so web and mobile cannot drift apart.
describe("web validation re-exports the shared contract", () => {
  it("uses the shared schema objects, not copies", () => {
    expect(validation.reminderCreateSchema).toBe(shared.reminderCreateSchema);
    expect(reminderValidation.reminderPatchLifecycleSchema).toBe(shared.reminderPatchLifecycleSchema);
    expect(reminderValidation.reminderApproveSchema).toBe(shared.reminderApproveSchema);
    expect(reminderValidation.reminderListQuerySchema).toBe(shared.reminderListQuerySchema);
    expect(validation.notificationPreferencesSchema).toBe(shared.notificationPreferencesSchema);
    expect(validation.profilePatchSchema).toBe(shared.profilePatchSchema);
    expect(validation.documentTypeSchema).toBe(shared.documentTypeSchema);
    expect(validation.iso8601DateSchema).toBe(shared.iso8601DateSchema);
    expect(validation.validationIssues).toBe(shared.validationIssues);
    expect(aiReminderOffsetSchema).toBe(shared.reminderOffsetSchema);
  });

  it("no longer exports the unused camelCase reminder PATCH schema", () => {
    expect("reminderPatchSchema" in shared).toBe(false);
  });

  it("re-exports every shared request schema", () => {
    // Request validators only; the client/response schemas (client header,
    // client-config, error body) are used by the API client, not re-exported.
    const clientContract = /^(client|apiError)|ResponseSchema$/;
    const schemaNames = Object.keys(shared).filter((name) => name.endsWith("Schema") && !clientContract.test(name));
    expect(schemaNames.length).toBeGreaterThan(0);
    for (const name of schemaNames) {
      const reExported = name in validation || name in reminderValidation;
      expect(reExported, name).toBe(true);
    }
  });
});
