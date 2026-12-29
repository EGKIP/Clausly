import { useEffect, useMemo } from "react";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider, useAuth, type AuthClient } from "./src/auth/AuthProvider";
import { createSupabaseClient } from "./src/auth/supabase";
import { readConfig } from "./src/config";
import { clearDocumentsCache } from "./src/documents/cache";
import { DocumentsProvider } from "./src/documents/DocumentsProvider";
import { createSupabaseDocumentsSource, emptyDocumentsSource, type DocumentsSource } from "./src/documents/source";
import { RemindersProvider } from "./src/reminders/RemindersProvider";
import { createSupabaseRemindersSource, emptyRemindersSource, type RemindersSource } from "./src/reminders/source";
import { UploaderContext, type Uploader } from "./src/upload/useUpload";
import { RootTabs } from "./src/navigation/RootTabs";
import { RestoringScreen } from "./src/screens/RestoringScreen";
import { SignInScreen } from "./src/screens/SignInScreen";
import { ThemeProvider } from "./src/theme/ThemeProvider";

export { LEGAL_NOTICE } from "./src/components/LegalNotice";

// Signed-in tabs stay unmounted until session restoration finishes (S09).
function Gate({ configured }: { configured: boolean }) {
  const { status } = useAuth();
  const queryClient = useQueryClient();
  // Signing out (or losing the session) drops every cached document: in memory
  // and on disk, so nothing from one account is visible to the next.
  useEffect(() => {
    if (status !== "signedOut") return;
    queryClient.clear();
    void clearDocumentsCache();
  }, [status, queryClient]);
  if (status === "loading") return <RestoringScreen />;
  if (status === "signedOut") return <SignInScreen configured={configured} />;
  return <RootTabs />;
}

// A client used only when the build has no Supabase config: it never touches the
// network, so the app shows a clear "not configured" sign-in screen instead of crashing.
const unconfiguredClient: AuthClient = {
  getSession: async () => ({ data: { session: null }, error: null }),
  signInWithPassword: async () => {
    throw new Error("Sign-in is not configured.");
  },
  signOut: async () => ({ error: null }),
  onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
  startAutoRefresh: async () => {},
  stopAutoRefresh: async () => {},
} as unknown as AuthClient;

// Every prop is injectable for tests; production builds create them from config.
export default function App({
  client,
  documentsSource,
  remindersSource,
  queryClient: injectedQueryClient,
  uploader,
}: {
  client?: AuthClient;
  documentsSource?: DocumentsSource;
  remindersSource?: RemindersSource;
  queryClient?: QueryClient;
  uploader?: Uploader;
}) {
  const config = useMemo(() => readConfig(), []);
  const supabase = useMemo(() => (config ? createSupabaseClient(config) : null), [config]);
  const authClient = useMemo<AuthClient>(
    () => client ?? supabase?.auth ?? unconfiguredClient,
    [client, supabase],
  );
  const source = useMemo<DocumentsSource>(
    () => documentsSource ?? (supabase ? createSupabaseDocumentsSource(supabase) : emptyDocumentsSource),
    [documentsSource, supabase],
  );
  const reminders = useMemo<RemindersSource>(
    () => remindersSource ?? (supabase ? createSupabaseRemindersSource(supabase) : emptyRemindersSource),
    [remindersSource, supabase],
  );
  const queryClient = useMemo(
    () =>
      injectedQueryClient ??
      new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 30_000 } } }),
    [injectedQueryClient],
  );
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider client={authClient}>
            <DocumentsProvider source={source}>
              <RemindersProvider source={reminders}>
                <UploaderContext.Provider value={uploader}>
                  <Gate configured={Boolean(client ?? config)} />
                </UploaderContext.Provider>
              </RemindersProvider>
            </DocumentsProvider>
          </AuthProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
