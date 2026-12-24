import { createContext, useContext, type ReactNode } from "react";
import { emptyDocumentsSource, type DocumentsSource } from "./source";

const DocumentsContext = createContext<DocumentsSource>(emptyDocumentsSource);

export function DocumentsProvider({ source, children }: { source: DocumentsSource; children: ReactNode }) {
  return <DocumentsContext.Provider value={source}>{children}</DocumentsContext.Provider>;
}

export function useDocumentsSource(): DocumentsSource {
  return useContext(DocumentsContext);
}
