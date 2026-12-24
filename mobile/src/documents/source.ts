import type { SupabaseClient } from "@supabase/supabase-js";
import { CLAUSE_COLUMNS, DETAIL_COLUMNS, toDocumentDetail, type DocumentDetail } from "./detail";
import { LIST_COLUMNS, toListItem, type DocumentListItem } from "./types";

export type DocumentsSource = {
  list: () => Promise<DocumentListItem[]>;
  /** Null when the document does not exist or belongs to someone else. */
  get: (id: string) => Promise<DocumentDetail | null>;
};

// Page size for the first list. Pagination arrives with larger accounts; the web
// list is likewise unpaginated today.
const LIST_LIMIT = 200;

// Read under RLS with the user's own session: no user_id filter is needed (the
// policy "Users can read their documents" scopes rows), and no service-role key
// is involved. Mutations (upload, delete) go through the API routes, not here.
export function createSupabaseDocumentsSource(client: Pick<SupabaseClient, "from">): DocumentsSource {
  return {
    async list() {
      const { data, error } = await client
        .from("documents")
        .select(LIST_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(LIST_LIMIT);
      if (error) throw new Error("Could not load documents.");
      return (data ?? []).flatMap((row) => {
        const item = toListItem(row);
        return item ? [item] : [];
      });
    },
    async get(id) {
      const { data: row, error } = await client
        .from("documents")
        .select(DETAIL_COLUMNS)
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error("Could not load the document.");
      if (!row) return null;
      // Clauses only mean something once analysis has finished.
      if ((row as { status?: unknown }).status !== "ready") return toDocumentDetail(row, []);
      const { data: clauses, error: clausesError } = await client
        .from("clauses")
        .select(CLAUSE_COLUMNS)
        .eq("document_id", id)
        .order("page_number", { ascending: true });
      // An error must not look like a contract with no clauses.
      if (clausesError) throw new Error("Could not load the document.");
      return toDocumentDetail(row, clauses ?? []);
    },
  };
}

// Used when the build has no Supabase config: there is nothing to read.
export const emptyDocumentsSource: DocumentsSource = { list: async () => [], get: async () => null };
