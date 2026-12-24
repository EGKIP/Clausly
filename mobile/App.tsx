import { useMemo } from "react";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider, useAuth, type AuthClient } from "./src/auth/AuthProvider";
import { createSupabaseClient } from "./src/auth/supabase";
import { readConfig } from "./src/config";
import { RootTabs } from "./src/navigation/RootTabs";
import { RestoringScreen } from "./src/screens/RestoringScreen";
import { SignInScreen } from "./src/screens/SignInScreen";
import { ThemeProvider } from "./src/theme/ThemeProvider";

export { LEGAL_NOTICE } from "./src/components/LegalNotice";

// Signed-in tabs stay unmounted until session restoration finishes (S09).
function Gate({ configured }: { configured: boolean }) {
  const { status } = useAuth();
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

// `client` is injectable for tests; production builds create it from config.
export default function App({ client }: { client?: AuthClient }) {
  const config = useMemo(() => readConfig(), []);
  const authClient = useMemo<AuthClient>(
    () => client ?? (config ? createSupabaseClient(config).auth : unconfiguredClient),
    [client, config],
  );
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider client={authClient}>
          <Gate configured={Boolean(client ?? config)} />
        </AuthProvider>
        <StatusBar style="auto" />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
