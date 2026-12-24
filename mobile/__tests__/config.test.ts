import { readConfig } from "../src/config";

describe("readConfig", () => {
  it("returns null unless both public values are set", () => {
    expect(readConfig({})).toBeNull();
    expect(readConfig({ EXPO_PUBLIC_SUPABASE_URL: "https://x.supabase.co" })).toBeNull();
    expect(readConfig({ EXPO_PUBLIC_SUPABASE_ANON_KEY: "anon" })).toBeNull();
    expect(
      readConfig({ EXPO_PUBLIC_SUPABASE_URL: " ", EXPO_PUBLIC_SUPABASE_ANON_KEY: "anon" }),
    ).toBeNull();
  });

  it("reads and trims the Supabase URL and anon key", () => {
    expect(
      readConfig({
        EXPO_PUBLIC_SUPABASE_URL: " https://x.supabase.co ",
        EXPO_PUBLIC_SUPABASE_ANON_KEY: "anon",
      }),
    ).toEqual({ supabaseUrl: "https://x.supabase.co", supabaseAnonKey: "anon" });
  });
});
