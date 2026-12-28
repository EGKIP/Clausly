// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { combineChunks, createChunks } from "@supabase/ssr";
import { middleware } from "../middleware";

// Uses the real @supabase/ssr client: a session too large for one cookie is
// split into chunks, and every chunk has to reach the browser after a refresh.
const COOKIE = "sb-project-auth-token";
const user = {
  id: "user-1",
  aud: "authenticated",
  email: "person@example.test",
  user_metadata: { filler: "x".repeat(4000) },
};

function session(label: string, expiresAt: number) {
  return {
    access_token: `header.${label}.signature`,
    refresh_token: `refresh-${label}`,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: expiresAt,
    user,
  };
}

function encode(value: unknown) {
  return `base64-${Buffer.from(JSON.stringify(value)).toString("base64url")}`;
}

function requestWithExpiredSession(path: string) {
  const chunks = createChunks(COOKIE, encode(session("old", 1)));
  expect(chunks.length).toBeGreaterThan(1);
  return new NextRequest(`https://clausly.test${path}`, {
    headers: { cookie: chunks.map(({ name, value }) => `${name}=${value}`).join("; ") },
  });
}

async function refreshTokenIn(response: Awaited<ReturnType<typeof middleware>>) {
  const stored = await combineChunks(COOKIE, (name) => response.cookies.get(name)?.value);
  if (!stored) return null;
  return JSON.parse(Buffer.from(stored.replace("base64-", ""), "base64url").toString()).refresh_token;
}

describe("middleware session refresh", () => {
  let onboardedAt: string | null;

  beforeEach(() => {
    onboardedAt = "2026-06-07T00:00:00Z";
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.includes("/auth/v1/token")) {
        return Response.json(session("new", Math.floor(Date.now() / 1000) + 3600));
      }
      if (url.includes("/auth/v1/user")) return Response.json(user);
      if (url.includes("/rest/v1/users")) return Response.json({ onboarded_at: onboardedAt });
      throw new Error(`Unexpected request: ${url}`);
    }));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("returns every chunk of a refreshed session", async () => {
    const response = await middleware(requestWithExpiredSession("/dashboard"));

    expect(response.headers.get("location")).toBeNull();
    expect(await refreshTokenIn(response)).toBe("refresh-new");
  });

  it("marks a response carrying refreshed cookies as uncacheable", async () => {
    const response = await middleware(requestWithExpiredSession("/dashboard"));

    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("keeps the refreshed session when redirecting to onboarding", async () => {
    onboardedAt = null;

    const response = await middleware(requestWithExpiredSession("/dashboard"));

    expect(new URL(response.headers.get("location")!).pathname).toBe("/dashboard/welcome");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await refreshTokenIn(response)).toBe("refresh-new");
  });
});
