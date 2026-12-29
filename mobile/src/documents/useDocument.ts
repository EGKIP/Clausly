import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthProvider";
import type { DocumentDetail } from "./detail";
import { useDocumentsSource } from "./DocumentsProvider";
import { nextPollMs } from "./liveStatus";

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
    // An open document that is still processing fills itself in when analysis finishes.
    refetchInterval: (q) => nextPollMs(q.state.data ? [q.state.data] : null),
  });

  const [manual, setManual] = useState(false);
  const refresh = () => {
    setManual(true);
    void query.refetch().finally(() => setManual(false));
  };
  if (query.data === undefined) {
    return query.isError ? { kind: "error", retry: refresh } : { kind: "loading" };
  }
  if (query.data === null) return { kind: "missing" };
  return {
    kind: "detail",
    document: query.data,
    stale: query.isError,
    refreshing: manual && query.isRefetching,
    refresh,
  };
}
