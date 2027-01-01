// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const session = vi.hoisted(() => ({
  user: null as { id: string } | null,
  onboardedAt: null as string | null,
  profileReadFails: false,
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn(() => ({
    auth: {
      getUser: vi.fn(async () => ({ data: { user: session.user } })),
    },
    from: vi.fn(() => ({
      select: () => ({
        eq: () => ({
          single: async () =>
            session.profileReadFails
              ? { data: null, error: { message: "unavailable" } }
              : { data: { onboarded_at: session.onboardedAt }, error: null },
        }),
      }),
    })),
  })),
}));

describe("middleware OAuth fallback", () => {
  beforeEach(() => {
    vi.resetModules();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.test";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
  });

  it("forwards misplaced OAuth codes to the auth callback route", async () => {
    const { middleware } = await import("../middleware");
    const request = new NextRequest(
      "https://clausly.test/?code=oauth-code&next=%2Fdashboard"
    );

    const response = await middleware(request);

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "https://clausly.test/auth/callback?code=oauth-code&next=%2Fdashboard"
    );
  });
});

describe("middleware dashboard redirects", () => {
  beforeEach(() => {
    vi.resetModules();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.test";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
    session.user = null;
    session.onboardedAt = null;
    session.profileReadFails = false;
  });

  async function visit(path: string) {
    const { middleware } = await import("../middleware");
    const response = await middleware(new NextRequest(`https://clausly.test${path}`));
    const location = response.headers.get("location");
    return { status: response.status, location: location ? new URL(location) : null };
  }

  it("sends signed-out dashboard visits to login and keeps the destination", async () => {
    const { status, location } = await visit("/dashboard/documents/doc-1?tab=dates");

    expect(status).toBe(307);
    expect(location?.pathname).toBe("/login");
    expect(location?.searchParams.get("next")).toBe("/dashboard/documents/doc-1?tab=dates");
  });

  it("does not redirect signed-out visits outside the dashboard", async () => {
    expect((await visit("/pricing")).location).toBeNull();
  });

  it("sends signed-in users who have not onboarded to the welcome page", async () => {
    session.user = { id: "user-1" };

    const { status, location } = await visit("/dashboard?view=all");

    expect(status).toBe(307);
    expect(`${location?.pathname}${location?.search}`).toBe("/dashboard/welcome");
  });

  it("keeps the page an un-onboarded visitor asked for", async () => {
    session.user = { id: "user-1" };

    const { location } = await visit("/dashboard/documents/doc-1?clause=c-1");

    expect(location?.pathname).toBe("/dashboard/welcome");
    expect(location?.searchParams.get("next")).toBe("/dashboard/documents/doc-1?clause=c-1");
  });

  it("does not loop on the welcome page itself", async () => {
    session.user = { id: "user-1" };

    expect((await visit("/dashboard/welcome")).location).toBeNull();
  });

  it("lets onboarded users through to the dashboard", async () => {
    session.user = { id: "user-1" };
    session.onboardedAt = "2026-06-07T00:00:00Z";

    expect((await visit("/dashboard")).location).toBeNull();
  });

  it("does not send users to the welcome page when the profile read fails", async () => {
    session.user = { id: "user-1" };
    session.profileReadFails = true;

    expect((await visit("/dashboard/documents")).location).toBeNull();
  });
});
