import type { SupabaseClient } from "@supabase/supabase-js";
import { LIST_COLUMNS, toListItem, type DocumentListItem } from "./types";

export type DocumentsSource = { list: () => Promise<DocumentListItem[]> };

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
  };
}

// Used when the build has no Supabase config: there is nothing to read.
export const emptyDocumentsSource: DocumentsSource = { list: async () => [] };
