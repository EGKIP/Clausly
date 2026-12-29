import { z } from "zod";
import { boundedTextSchema, notificationPreferencesSchema } from "./schemas";

export const profilePatchSchema = z.object({
  displayName: boundedTextSchema(1, 80).optional(),
  notification_preferences: notificationPreferencesSchema.partial().optional(),
}).strict();

export const profileResponseSchema = z.object({
  displayName: z.string(),
  email: z.string(),
  notificationPreferences: notificationPreferencesSchema,
  plan: z.enum(["free", "pro"]),
  usage: z.object({
    documents: z.object({
      current: z.number().int().nonnegative(),
      limit: z.number().int().nonnegative().nullable(),
    }),
  }),
  mockMode: z.boolean(),
});

export type ProfilePatch = z.input<typeof profilePatchSchema>;
export type Profile = z.output<typeof profileResponseSchema>;
