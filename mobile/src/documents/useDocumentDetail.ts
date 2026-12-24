import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthProvider";
import { useDocumentsSource } from "./DocumentsProvider";
import type { DocumentDetail } from "./detail";

export type DetailView =
  | { kind: "loading" }
  | { kind: "error"; retry: () => void }
  | { kind: "notFound" }
  | { kind: "ready"; detail: DocumentDetail; refreshing: boolean };

// In-memory only (React Query). Unlike the list, detail is not persisted to disk
// yet: it holds contract text, so offline detail is a deliberate later decision.
// The query cache is cleared on sign-out (see App.tsx).
export function useDocumentDetail(id: string): DetailView {
  const userId = useAuth().session?.user.id ?? "";
  const source = useDocumentsSource();
  const query = useQuery({
    queryKey: ["document", userId, id],
    queryFn: () => source.get(id),
    enabled: Boolean(userId),
  });
  if (query.isError) return { kind: "error", retry: () => void query.refetch() };
  if (query.isPending) return { kind: "loading" };
  if (!query.data) return { kind: "notFound" };
  return { kind: "ready", detail: query.data, refreshing: query.isFetching };
}
