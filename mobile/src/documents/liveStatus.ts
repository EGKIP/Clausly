import type { SupabaseClient } from "@supabase/supabase-js";

export type LiveChange = { id: string | null };
export type LiveState = "connected" | "disconnected";
export type LiveHandlers = { onChange: (change: LiveChange) => void; onState: (state: LiveState) => void };

/** Pushes "a document of this user changed" and the connection state. Returns an unsubscribe. */
export type LiveStatusSource = {
  subscribe: (userId: string, handlers: LiveHandlers) => () => void;
};

// Documents that are still being processed refresh quickly while the run is young. A
// document stuck in a processing state (the server gives up after ~5 minutes) drops to
// a slow check so a foregrounded app never hammers the API.
export const POLL_FAST_MS = 5_000;
export const POLL_SLOW_MS = 60_000;
export const PROCESSING_FRESH_MS = 10 * 60_000;

// Optional because lists cached by an older build do not have it.
type Pollable = { status: string; createdAt: string; analysisStartedAt?: string | null };

/** How long until the next check, or false when nothing is still processing. */
export function nextPollMs(items: readonly Pollable[] | null | undefined, now = Date.now()): number | false {
  let delay: number | false = false;
  for (const item of items ?? []) {
    if (item.status !== "pending" && item.status !== "analyzing") continue;
    // Re-analyzing an old contract starts a new run, so age counts from the latest attempt.
    const since = Date.parse(item.analysisStartedAt ?? item.createdAt);
    const fresh = Number.isFinite(since) ? now - since < PROCESSING_FRESH_MS : true;
    if (fresh) return POLL_FAST_MS;
    delay = POLL_SLOW_MS;
  }
  return delay;
}

type ChannelClient = Pick<SupabaseClient, "channel" | "removeChannel">;

// Row changes arrive over Realtime under the same RLS policy as plain reads, so the
// user only ever hears about their own documents; the filter just keeps traffic small.
// Realtime only delivers once `documents` is in the `supabase_realtime` publication;
// until then the polling above is what keeps the screen live.
export function createSupabaseLiveStatusSource(client: ChannelClient): LiveStatusSource {
  return {
    subscribe(userId, { onChange, onState }) {
      // Never "*": Realtime cannot apply RLS (or this filter) to DELETE events. A delete
      // made elsewhere shows on the next re-read instead.
      const filter = { schema: "public", table: "documents", filter: `user_id=eq.${userId}` } as const;
      const onRow = (payload: { new: unknown }) => {
        const id = (payload.new as { id?: unknown } | null | undefined)?.id;
        onChange({ id: typeof id === "string" ? id : null });
      };
      const channel = client
        .channel(`documents-status:${userId}`)
        .on("postgres_changes", { event: "INSERT", ...filter }, onRow)
        .on("postgres_changes", { event: "UPDATE", ...filter }, onRow)
        .subscribe((status) => {
          onState(status === "SUBSCRIBED" ? "connected" : "disconnected");
        });
      return () => {
        void client.removeChannel(channel);
      };
    },
  };
}

export const emptyLiveStatusSource: LiveStatusSource = { subscribe: () => () => {} };
