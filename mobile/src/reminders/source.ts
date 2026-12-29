import type { SupabaseClient } from "@supabase/supabase-js";
import { LISTED_STATUSES, REMINDER_COLUMNS, toReminderItem, type ReminderItem } from "./types";

export type RemindersSource = { list: () => Promise<ReminderItem[]> };

// Read under RLS with the user's own session ("Users can read their reminders" scopes
// rows). Approve, edit and ignore go through the API routes, never direct writes.
export function createSupabaseRemindersSource(client: Pick<SupabaseClient, "from">): RemindersSource {
  return {
    async list() {
      const { data, error } = await client
        .from("reminders")
        .select(REMINDER_COLUMNS)
        .in("status", [...LISTED_STATUSES])
        .order("fire_on", { ascending: true });
      if (error) throw new Error("Could not load reminders.");
      return (data ?? []).flatMap((row) => toReminderItem(row) ?? []);
    },
  };
}

// Used when the build has no Supabase config: there is nothing to read.
export const emptyRemindersSource: RemindersSource = { list: async () => [] };
