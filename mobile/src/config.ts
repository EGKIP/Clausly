// Public client configuration. Only the Supabase URL and anon (publishable) key
// belong in the app; never a service-role key (docs/mobile/PLAN.md rule 1).
// Values come from EXPO_PUBLIC_* env vars at bundle time (see mobile/.env.example).
export type AppConfig = { supabaseUrl: string; supabaseAnonKey: string };

type RawConfig = { url?: string; anonKey?: string };

// Expo inlines EXPO_PUBLIC_* only for direct `process.env.EXPO_PUBLIC_NAME`
// references. Do not alias `process.env` or read it dynamically here, or release
// builds silently lose the values (tests inject `raw` instead).
export function readConfig(
  raw: RawConfig = {
    url: process.env.EXPO_PUBLIC_SUPABASE_URL,
    anonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  },
): AppConfig | null {
  const supabaseUrl = raw.url?.trim();
  const supabaseAnonKey = raw.anonKey?.trim();
  if (!supabaseUrl || !supabaseAnonKey) return null;
  return { supabaseUrl, supabaseAnonKey };
}

// Origin of the Clausly web app that serves /api/* (e.g. https://staging.example.com).
// Optional: without it the app still reads documents but upload is unavailable.
// Direct `process.env.EXPO_PUBLIC_API_URL` reference so Expo inlines it (see above).
// The bearer token is sent here, so plain http is accepted only for this machine
// (a local relay or dev server). Anything but a bare origin is rejected.
const SAFE_ORIGIN = /^(https:\/\/[a-z0-9.-]+|http:\/\/(localhost|127\.0\.0\.1))(:\d+)?$/i;

export function readApiUrl(raw: string | undefined = process.env.EXPO_PUBLIC_API_URL): string | null {
  const value = raw?.trim().replace(/\/+$/, "");
  return value && SAFE_ORIGIN.test(value) ? value : null;
}
