import type { Session } from "@supabase/supabase-js";
import type { AuthClient } from "../src/auth/AuthProvider";

export function makeSession(overrides: Partial<Session> = {}): Session {
  return {
    access_token: "access-token-1",
    refresh_token: "refresh-token-1",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    token_type: "bearer",
    user: { id: "user-1", email: "reader@example.test" } as Session["user"],
    ...overrides,
  };
}

type Listener = (event: string, session: Session | null) => void;

// Controllable stand-in for supabase-js auth. No network, no real tokens.
export function createFakeAuth(initial: Session | null = null) {
  let session = initial;
  const listeners = new Set<Listener>();
  const emit = (event: string, next: Session | null) => {
    session = next;
    listeners.forEach((listener) => listener(event, next));
  };

  const auth = {
    getSession: jest.fn(async () => ({ data: { session }, error: null })),
    signInWithPassword: jest.fn(async (_credentials: unknown) => ({
      data: { session: null, user: null },
      error: { status: 400, code: "invalid_credentials", name: "AuthApiError" },
    })) as jest.Mock,
    signOut: jest.fn(async (_options?: unknown) => {
      emit("SIGNED_OUT", null);
      return { error: null };
    }) as jest.Mock,
    onAuthStateChange: jest.fn((callback: Listener) => {
      listeners.add(callback);
      return { data: { subscription: { unsubscribe: () => listeners.delete(callback) } } };
    }),
    startAutoRefresh: jest.fn(async () => {}),
    stopAutoRefresh: jest.fn(async () => {}),
  };

  return {
    auth,
    client: auth as unknown as AuthClient,
    emit,
    setSession: (next: Session | null) => {
      session = next;
    },
  };
}
