import { readConfig } from "../src/config";

describe("readConfig", () => {
  it("returns null unless both public values are set", () => {
    expect(readConfig({})).toBeNull();
    expect(readConfig({ url: "https://x.supabase.co" })).toBeNull();
    expect(readConfig({ anonKey: "anon" })).toBeNull();
    expect(readConfig({ url: " ", anonKey: "anon" })).toBeNull();
  });

  it("reads and trims the Supabase URL and anon key", () => {
    expect(readConfig({ url: " https://x.supabase.co ", anonKey: "anon" })).toEqual({
      supabaseUrl: "https://x.supabase.co",
      supabaseAnonKey: "anon",
    });
  });

  it("defaults to the EXPO_PUBLIC_* environment variables", () => {
    const original = { ...process.env };
    process.env.EXPO_PUBLIC_SUPABASE_URL = "https://env.supabase.co";
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = "env-anon";
    try {
      expect(readConfig()).toEqual({
        supabaseUrl: "https://env.supabase.co",
        supabaseAnonKey: "env-anon",
      });
    } finally {
      process.env = original;
    }
  });
});
