import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AppState } from "react-native";
import type { Session, SupabaseClient } from "@supabase/supabase-js";

// Only the slice of supabase-js auth this provider uses, so tests can inject a fake.
export type AuthClient = Pick<
  SupabaseClient["auth"],
  | "getSession"
  | "signInWithPassword"
  | "signOut"
  | "onAuthStateChange"
  | "startAutoRefresh"
  | "stopAutoRefresh"
>;

export type AuthStatus = "loading" | "signedOut" | "signedIn";

export type SignInResult = { ok: true } | { ok: false; message: string };

export type AuthState = {
  status: AuthStatus;
  session: Session | null;
  /** True when a signed-in session was lost without the user signing out (expired or revoked). */
  sessionExpired: boolean;
  signIn: (email: string, password: string) => Promise<SignInResult>;
  signOut: () => Promise<void>;
  /** Matches `ApiClientOptions.getAccessToken` in @clausly/shared (ADR-0003 bearer auth). */
  getAccessToken: () => Promise<string | null>;
};

const AuthContext = createContext<AuthState | null>(null);

export const INVALID_CREDENTIALS_MESSAGE = "Incorrect email or password.";
export const NETWORK_ERROR_MESSAGE =
  "Couldn't reach Clausly. Check your connection and try again.";
export const GENERIC_ERROR_MESSAGE = "Couldn't sign in. Please try again.";

// The raw auth error is never shown or logged: it can echo the email address.
function messageFor(error: { status?: number; name?: string; code?: string }): string {
  if (error.code === "invalid_credentials" || error.status === 400) {
    return INVALID_CREDENTIALS_MESSAGE;
  }
  if (error.name === "AuthRetryableFetchError" || !error.status) {
    return NETWORK_ERROR_MESSAGE;
  }
  return GENERIC_ERROR_MESSAGE;
}

export function AuthProvider({ client, children }: { client: AuthClient; children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [session, setSession] = useState<Session | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const hadSession = useRef(false);
  const userSignedOut = useRef(false);

  const applySession = useCallback((next: Session | null) => {
    if (next) {
      hadSession.current = true;
      userSignedOut.current = false;
      setSessionExpired(false);
      setSession(next);
      setStatus("signedIn");
      return;
    }
    // Losing a live session we did not end ourselves means it expired or was revoked.
    setSessionExpired(hadSession.current && !userSignedOut.current);
    hadSession.current = false;
    setSession(null);
    setStatus("signedOut");
  }, []);

  // Restore on launch. getSession() reads the Keychain and refreshes an expired
  // access token; if the refresh token is no longer valid it yields no session.
  useEffect(() => {
    let cancelled = false;
    client.getSession().then(
      ({ data }) => {
        if (!cancelled) applySession(data.session);
      },
      () => {
        if (!cancelled) applySession(null);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [client, applySession]);

  // Stay in step with refresh / revocation. Do not call back into the auth
  // client from this callback (supabase-js can deadlock); only set state.
  useEffect(() => {
    const { data } = client.onAuthStateChange((event, next) => {
      if (event === "SIGNED_OUT") applySession(null);
      else if (next && event !== "INITIAL_SESSION") applySession(next);
    });
    return () => data.subscription.unsubscribe();
  }, [client, applySession]);

  // Refresh only while foregrounded: no timers running in the background, and an
  // immediate refresh tick when the app returns to the foreground.
  useEffect(() => {
    if (AppState.currentState === "active") void client.startAutoRefresh();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void client.startAutoRefresh();
      else void client.stopAutoRefresh();
    });
    return () => {
      subscription.remove();
      void client.stopAutoRefresh();
    };
  }, [client]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<SignInResult> => {
      try {
        const { data, error } = await client.signInWithPassword({ email: email.trim(), password });
        if (error || !data.session) {
          return { ok: false, message: error ? messageFor(error) : GENERIC_ERROR_MESSAGE };
        }
        applySession(data.session);
        return { ok: true };
      } catch {
        return { ok: false, message: NETWORK_ERROR_MESSAGE };
      }
    },
    [client, applySession],
  );

  const signOut = useCallback(async () => {
    userSignedOut.current = true;
    // Prefer a global sign-out (revokes the refresh token server-side). If that
    // fails (e.g. offline), still clear the local session so the user is signed out.
    try {
      const { error } = await client.signOut();
      if (error) await client.signOut({ scope: "local" });
    } catch {
      await client.signOut({ scope: "local" }).catch(() => undefined);
    }
    applySession(null);
  }, [client, applySession]);

  const getAccessToken = useCallback(async () => {
    const { data } = await client.getSession();
    return data.session?.access_token ?? null;
  }, [client]);

  const value = useMemo<AuthState>(
    () => ({ status, session, sessionExpired, signIn, signOut, getAccessToken }),
    [status, session, sessionExpired, signIn, signOut, getAccessToken],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside <AuthProvider>.");
  return value;
}
