import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, type ReminderPatch } from "@clausly/shared";
import { useApiClient } from "../api/useApiClient";
import { useAuth } from "../auth/AuthProvider";
import { useRemindersSource } from "./RemindersProvider";
import type { ReminderItem } from "./types";

export const PAST_MESSAGE = "This reminder's date has already passed. Edit it to a future date first.";
export const CHANGED_MESSAGE = "This reminder changed since you opened it. Check its current status and try again.";
export const SESSION_MESSAGE = "Your session has expired. Sign out and sign in again.";
export const FAILED_MESSAGE = "Couldn't save that. Check your connection and try again.";

// Fixed wording per case: raw server text can carry database details.
export function reminderErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return FAILED_MESSAGE;
  if (error.code === "REMINDER_PAST") return PAST_MESSAGE;
  if (error.status === 409 || error.status === 404) return CHANGED_MESSAGE;
  if (error.status === 401) return SESSION_MESSAGE;
  return FAILED_MESSAGE;
}

/** Null on success, otherwise the message to show. */
export type ActionResult = Promise<string | null>;

// Reminder text comes from contracts, so it stays in memory only: signing out clears
// the query client.
export function useReminders() {
  const userId = useAuth().session?.user.id ?? "";
  const source = useRemindersSource();
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(new Set());
  const [manual, setManual] = useState(false);

  const key = ["reminders", userId];
  const query = useQuery({ queryKey: key, queryFn: () => source.list(), enabled: Boolean(userId) });

  async function run(
    id: string,
    send: (client: NonNullable<typeof api>) => Promise<unknown>,
    apply: (item: ReminderItem) => ReminderItem | null,
  ): ActionResult {
    if (!api) return FAILED_MESSAGE;
    setPendingIds((current) => new Set(current).add(id));
    try {
      await send(api);
      // A read that started before the save would put the old row back.
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData<ReminderItem[]>(key, (items) =>
        items?.flatMap((item) => (item.id === id ? (apply(item) ?? []) : item)),
      );
      return null;
    } catch (error) {
      return reminderErrorMessage(error);
    } finally {
      setPendingIds((current) => new Set([...current].filter((value) => value !== id)));
      // Also after a failure: the save may have landed even though the reply was lost.
      void queryClient.invalidateQueries({ queryKey: key });
    }
  }

  return {
    items: query.data ?? null,
    failed: query.isError,
    refreshing: manual && query.isFetching,
    refresh: () => {
      setManual(true);
      void query.refetch().finally(() => setManual(false));
    },
    /** False when this build has no API origin: reminders can be read but not changed. */
    canEdit: api !== null,
    pendingIds,
    approve: (id: string) =>
      run(id, (client) => client.approveReminder(id), (item) => ({ ...item, status: "approved" })),
    ignore: (id: string) => run(id, (client) => client.dismissReminder(id), () => null),
    update: (id: string, patch: Pick<ReminderPatch, "title" | "description" | "fire_on">) =>
      run(id, (client) => client.updateReminder(id, patch), (item) => ({
        ...item,
        title: patch.title ?? item.title,
        description: patch.description ?? item.description,
        fireOn: patch.fire_on ?? item.fireOn,
      })),
  };
}
