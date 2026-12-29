import { ApiError, apiErrorBodySchema, createApiClient, type FetchLike } from "@clausly/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSupabaseClient, db, resetSupabaseMock, seedDocument, seedReminder, seedUser, setSupabaseUser, userA } from "@/../tests/helpers/supabase";

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => createSupabaseClient() }));

import { GET as clientConfig } from "@/app/api/client-config/route";
import { GET as getProfile, PATCH as patchProfile } from "@/app/api/profile/route";
import { DELETE as dismissReminder, PATCH as patchReminder } from "@/app/api/reminders/[id]/route";
import { POST as approveReminder } from "@/app/api/reminders/[id]/approve/route";

// Runs the shared API client against the real route handlers, so a mismatch
// between what the mobile client sends and what the routes accept fails here.
const routeFetch: FetchLike = async (url, init) => {
  const request = new Request(url, init);
  const { pathname } = new URL(url);
  const context = (id: string) => ({ params: Promise.resolve({ id }) });
  let match: RegExpExecArray | null;
  let response: Response;
  if (pathname === "/api/client-config" && init.method === "GET") {
    response = await clientConfig(request);
  } else if (pathname === "/api/profile" && init.method === "GET") {
    response = await getProfile();
  } else if (pathname === "/api/profile" && init.method === "PATCH") {
    response = await patchProfile(request);
  } else if ((match = /^\/api\/reminders\/([^/]+)\/approve$/.exec(pathname)) && init.method === "POST") {
    response = await approveReminder(request, context(decodeURIComponent(match[1])));
  } else if ((match = /^\/api\/reminders\/([^/]+)$/.exec(pathname)) && init.method === "PATCH") {
    response = await patchReminder(request, context(decodeURIComponent(match[1])));
  } else if ((match = /^\/api\/reminders\/([^/]+)$/.exec(pathname)) && init.method === "DELETE") {
    response = await dismissReminder(request, context(decodeURIComponent(match[1])));
  } else {
    throw new Error(`No route handler wired for ${init.method} ${pathname}`);
  }
  return { status: response.status, ok: response.ok, text: () => response.text() };
};

const api = createApiClient({
  baseUrl: "http://localhost.test",
  client: { platform: "ios", version: "1.0.0" },
  getAccessToken: () => "test-access-token",
  fetch: routeFetch,
});

const futureDate = () => new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);

describe("shared API client against the route handlers", () => {
  beforeEach(() => resetSupabaseMock(userA));

  it("reads client-config and sees its own client header", async () => {
    const config = await api.getClientConfig();
    expect(config).toMatchObject({ client: { platform: "ios", version: "1.0.0" }, upgradeRequired: false });
  });

  it("updates a reminder with the shared PATCH contract", async () => {
    const reminder = seedReminder(seedDocument(userA).id, userA, { status: "suggested" });
    const fireOn = futureDate();

    await api.updateReminder(reminder.id, { fire_on: fireOn, reminder_time: "09:30" });

    expect(db().reminders[0]).toMatchObject({ fire_on: fireOn, reminder_time: "09:30", status: "suggested" });
  });

  it("reads and updates Settings using the shared profile contract", async () => {
    seedUser(userA, { subscription_tier: "free" });
    const before = await api.getProfile();
    expect(before).toMatchObject({ email: userA.email, plan: "free", mockMode: false });

    await expect(api.updateProfile({
      displayName: "  Native QA  ",
      notification_preferences: { email: false },
    })).resolves.toMatchObject({
      displayName: "Native QA", notificationPreferences: { email: false },
    });
    await expect(api.getProfile()).resolves.toMatchObject({
      displayName: "Native QA", notificationPreferences: { email: false },
    });
  });

  it("does not return a real settings profile to a signed-out caller", async () => {
    setSupabaseUser(null);
    await expect(api.getProfile()).rejects.toMatchObject({ status: 401 });
  });

  it("surfaces a route validation error as ApiError with issues", async () => {
    const reminder = seedReminder(seedDocument(userA).id, userA, { status: "suggested" });

    const error = await api.updateReminder(reminder.id, { reminder_time: "25:00" }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, issues: [expect.objectContaining({ path: "reminder_time" })] });
  });

  it("surfaces REMINDER_PAST from approval with its code", async () => {
    const reminder = seedReminder(seedDocument(userA).id, userA, { status: "suggested", fire_on: "2026-01-05" });

    const error = await api.approveReminder(reminder.id).catch((caught: unknown) => caught);

    expect(error).toMatchObject({ status: 409, code: "REMINDER_PAST" });
    expect(db().reminders[0].status).toBe("suggested");
  });

  it("approves a future reminder", async () => {
    const reminder = seedReminder(seedDocument(userA).id, userA, { status: "suggested", fire_on: futureDate() });

    const result = await api.approveReminder(reminder.id);

    expect(apiErrorBodySchema.safeParse(result).success).toBe(false);
    expect(db().reminders[0].status).toBe("approved");
  });

  it("ignores a suggested reminder, which then cannot be approved", async () => {
    const reminder = seedReminder(seedDocument(userA).id, userA, { status: "suggested", fire_on: futureDate() });

    await api.dismissReminder(reminder.id);

    expect(db().reminders[0].status).toBe("ignored");
    await expect(api.approveReminder(reminder.id)).rejects.toMatchObject({ status: 409 });
  });
});
