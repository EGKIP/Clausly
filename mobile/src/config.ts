// Public client configuration. Only the Supabase URL and anon (publishable) key
// belong in the app; never a service-role key (docs/mobile/PLAN.md rule 1).
// Values come from EXPO_PUBLIC_* env vars at bundle time (see mobile/.env.example).
export type AppConfig = { supabaseUrl: string; supabaseAnonKey: string };

export function readConfig(
  env: Record<string, string | undefined> = process.env,
): AppConfig | null {
  const supabaseUrl = env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const supabaseAnonKey = env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!supabaseUrl || !supabaseAnonKey) return null;
  return { supabaseUrl, supabaseAnonKey };
}
