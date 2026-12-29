import { createContext, useContext, useEffect, type ReactNode } from "react";
import { AppState } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthProvider";
import { emptyLiveStatusSource, type LiveStatusSource } from "./liveStatus";

const LiveStatusContext = createContext<LiveStatusSource>(emptyLiveStatusSource);

export function LiveStatusProvider({ source, children }: { source: LiveStatusSource; children: ReactNode }) {
  return <LiveStatusContext.Provider value={source}>{children}</LiveStatusContext.Provider>;
}

// Mounted only while signed in. Any change to one of the user's documents refetches the
// list and that document's detail; the unsubscribe on cleanup runs on sign-out (the
// signed-in tree unmounts) and on an account switch (userId changes), so one account's
// channel never outlives its session.
export function useLiveDocumentStatus() {
  const userId = useAuth().session?.user.id ?? "";
  const source = useContext(LiveStatusContext);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!userId) return;
    const catchUp = () => {
      void queryClient.invalidateQueries({ queryKey: ["documents", userId] });
      void queryClient.invalidateQueries({ queryKey: ["document", userId] });
    };
    const unsubscribe = source.subscribe(userId, {
      onChange: ({ id }) => {
        void queryClient.invalidateQueries({ queryKey: ["documents", userId] });
        void queryClient.invalidateQueries({ queryKey: id ? ["document", userId, id] : ["document", userId] });
      },
      // Events sent while the socket was down are gone, so every (re)connect re-reads.
      onState: (state) => {
        if (state === "connected") catchUp();
      },
    });
    // iOS drops sockets while the app is suspended: re-read when it comes back.
    const appState = AppState.addEventListener("change", (next) => {
      if (next === "active") catchUp();
    });
    return () => {
      appState.remove();
      unsubscribe();
    };
  }, [userId, source, queryClient]);
}
