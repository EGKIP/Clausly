import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthProvider";
import { readDocumentsCache, writeDocumentsCache } from "./cache";
import { useDocumentsSource } from "./DocumentsProvider";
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
      const items = await source.list();
      await writeDocumentsCache(userId, items);
      return items;
    },
    enabled: Boolean(userId),
  });

  const refresh = () => void live.refetch();
  const items = live.data ?? cached.data ?? null;

  if (items === null) {
    // Wait for the cache read too, so a cached list never flashes the spinner then the list.
    if (live.isError && !cached.isPending) return { kind: "error", retry: refresh };
    return { kind: "loading" };
  }
  const refreshing = live.isFetching;
  if (items.length === 0 && !live.isError) return { kind: "empty", refreshing, refresh };
  return { kind: "list", items, stale: live.isError, refreshing, refresh };
}
