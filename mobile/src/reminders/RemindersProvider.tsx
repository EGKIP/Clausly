import { createContext, useContext, type ReactNode } from "react";
import { emptyRemindersSource, type RemindersSource } from "./source";

const RemindersContext = createContext<RemindersSource>(emptyRemindersSource);

export function RemindersProvider({ source, children }: { source: RemindersSource; children: ReactNode }) {
  return <RemindersContext.Provider value={source}>{children}</RemindersContext.Provider>;
}

export function useRemindersSource(): RemindersSource {
  return useContext(RemindersContext);
}
