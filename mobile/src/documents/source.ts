import type { SupabaseClient } from "@supabase/supabase-js";
import { CLAUSE_COLUMNS, DATE_COLUMNS, DETAIL_COLUMNS, toDetail, type DocumentDetail } from "./detail";
import { LIST_COLUMNS, toListItem, type DocumentListItem } from "./types";

export type DocumentsSource = {
  list: () => Promise<DocumentListItem[]>;
  /** Null when the document does not exist or is not the signed-in user's (RLS hides it). */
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
      const [doc, clauses, dates] = await Promise.all([
        client.from("documents").select(DETAIL_COLUMNS).eq("id", id).maybeSingle(),
        client.from("clauses").select(CLAUSE_COLUMNS).eq("document_id", id).order("page_number", { ascending: true }),
        client.from("dates").select(DATE_COLUMNS).eq("document_id", id).order("date_value", { ascending: true }),
      ]);
      if (doc.error || clauses.error || dates.error) throw new Error("Could not load this contract.");
      if (!doc.data) return null;
      return toDetail(doc.data, clauses.data ?? [], dates.data ?? []);
    },
  };
}

// Used when the build has no Supabase config: there is nothing to read.
export const emptyDocumentsSource: DocumentsSource = { list: async () => [], get: async () => null };
