// The request schemas live in @clausly/shared so the web routes and the mobile
// client validate against one contract. Kept as a re-export so existing
// imports of "@/lib/validation" keep working.
export {
  boundedTextSchema,
  documentTypeSchema,
  iso8601DateSchema,
  notificationPreferencesSchema,
  reminderChannelSchema,
  reminderCreateSchema,
  reminderOffsetSchema,
  reminderOffsetValues,
  reminderPatchSchema,
  reminderStatusSchema,
  reminderTypeSchema,
  validationIssues,
} from "@clausly/shared";
export type { ReminderOffset } from "@clausly/shared";
