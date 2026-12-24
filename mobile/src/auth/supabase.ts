import "react-native-url-polyfill/auto";
import { createClient } from "@supabase/supabase-js";
import type { AppConfig } from "../config";
import { secureStorage } from "./secureStorage";

// Anon key + the user's own session only (RLS is the authorization boundary).
// Tokens persist in the Keychain via secureStorage. Auto-refresh is driven by the
// app lifecycle in AuthProvider rather than a background timer.
export function createSupabaseClient(config: AppConfig) {
  return createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: {
      storage: secureStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });
}
