import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthProvider";
import type { DocumentDetail } from "./detail";
import { useDocumentsSource } from "./DocumentsProvider";

export type DocumentView =
  | { kind: "loading" }
  | { kind: "error"; retry: () => void }
  | { kind: "missing" }
  | { kind: "detail"; document: DocumentDetail; stale: boolean; refreshing: boolean; refresh: () => void };

// Summaries and source quotes are contract text, so the detail stays in memory only:
// it is never written to the offline cache, and signing out clears the query client.
export function useDocument(id: string): DocumentView {
  const userId = useAuth().session?.user.id ?? "";
  const source = useDocumentsSource();
  const query = useQuery({
    queryKey: ["document", userId, id],
    queryFn: () => source.get(id),
    enabled: Boolean(userId),
    staleTime: 0, // reopening always rechecks, e.g. after analysis finishes
  });

  const refresh = () => void query.refetch();
  if (query.data === undefined) {
    return query.isError ? { kind: "error", retry: refresh } : { kind: "loading" };
  }
  if (query.data === null) return { kind: "missing" };
  return {
    kind: "detail",
    document: query.data,
    stale: query.isError,
    refreshing: query.isRefetching,
    refresh,
  };
}
