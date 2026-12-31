import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthProvider";
import { currentCacheEpoch, readDocumentsCache, writeDocumentsCache } from "./cache";
import { useDocumentsSource } from "./DocumentsProvider";
import { nextPollMs } from "./liveStatus";
import type { DocumentListItem } from "./types";

export type DocumentsView =
  | { kind: "loading" }
  | { kind: "error"; retry: () => void }
  | { kind: "empty"; refreshing: boolean; refresh: () => void }
  | {
      kind: "list";
      items: DocumentListItem[];
      /** True when the list is the saved copy because the latest refresh failed. */
      stale: boolean;
      refreshing: boolean;
      refresh: () => void;
    };

// Stale-while-revalidate: show the saved list immediately, fetch fresh in the
// background, and keep the saved list visible if the fetch fails (offline read).
export function useDocuments(): DocumentsView {
  const userId = useAuth().session?.user.id ?? "";
  const source = useDocumentsSource();
  const queryClient = useQueryClient();

  const cached = useQuery({
    queryKey: ["documents-cache", userId],
    queryFn: () => readDocumentsCache(userId),
    enabled: Boolean(userId),
    staleTime: Infinity,
    gcTime: 0,
  });

  const live = useQuery({
    queryKey: ["documents", userId],
    queryFn: async () => {
      const epoch = currentCacheEpoch(); // a sign-out during the request voids this write
      const items = await source.list();
      // Saved in the background: the list never waits on disk (e.g. a slow erase of the
      // previous account). Dropped if a sign-out happened since this request began.
      void writeDocumentsCache(userId, items, epoch);
      return items;
    },
    enabled: Boolean(userId),
    // Keeps "Analyzing" rows moving to ready/failed even if no push arrives. Before any
    // fetch has succeeded (a cold start offline) the saved list decides, so a cached
    // "Analyzing" row keeps retrying and recovers once reads work again.
    refetchInterval: (query) =>
      nextPollMs(query.state.data ?? queryClient.getQueryData<DocumentListItem[]>(["documents-cache", userId])),
  });

  // The spinner is for the first load and for a pull-to-refresh, not for background polls.
  const [manual, setManual] = useState(false);
  const refresh = () => {
    setManual(true);
    void live.refetch().finally(() => setManual(false));
  };
  const items = live.data ?? cached.data ?? null;

  if (items === null) {
    // Wait for the cache read too, so a cached list never flashes the spinner then the list.
    if (live.isError && !cached.isPending) return { kind: "error", retry: refresh };
    return { kind: "loading" };
  }
  const refreshing = live.isFetching && (manual || !live.isFetched);
  if (items.length === 0 && !live.isError) return { kind: "empty", refreshing, refresh };
  return { kind: "list", items, stale: live.isError, refreshing, refresh };
}
