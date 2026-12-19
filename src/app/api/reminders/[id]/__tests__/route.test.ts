import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSupabaseClient, db, jsonRequest, resetSupabaseMock, routeContext, seedDocument, seedReminder, setSupabaseUser, userA, userB, withoutRlsSimulation } from "@/../tests/helpers/supabase";

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => createSupabaseClient() }));

import { DELETE, GET, PATCH } from "../route";
import { POST as APPROVE } from "../approve/route";

describe("/api/reminders/[id]", () => {
  beforeEach(() => resetSupabaseMock(userA));

  it("returns 401 when unauthenticated", async () => {
    setSupabaseUser(null);

    const response = await PATCH(jsonRequest({ title: "Updated" }, { method: "PATCH" }), routeContext("missing"));

    expect(response.status).toBe(401);
  });

  it("gets a single owned reminder and denies cross-tenant reads", async () => {
    const document = seedDocument(userA);
    const reminder = seedReminder(document.id, userA, { title: "Owned reminder" });
    const otherDocument = seedDocument(userB);
    const otherReminder = seedReminder(otherDocument.id, userB, { title: "Other reminder" });

    const owned = await GET(new Request("http://localhost.test/api/reminders/" + reminder.id), routeContext(reminder.id));
    const blocked = await GET(new Request("http://localhost.test/api/reminders/" + otherReminder.id), routeContext(otherReminder.id));

    expect(owned.status).toBe(200);
    await expect(owned.json()).resolves.toMatchObject({ reminder: { id: reminder.id, title: "Owned reminder" } });
    expect(blocked.status).toBe(404);
  });

  it("does not mutate cross-tenant reminders", async () => {
    const document = seedDocument(userB);
    const reminder = seedReminder(document.id, userB, { status: "suggested" });

    const response = await PATCH(jsonRequest({ title: "Updated" }, { method: "PATCH" }), routeContext(reminder.id));

    expect(response.status).toBe(404);
    expect(db().reminders[0].status).toBe("suggested");
    expect(db().reminders[0].title).toBe("Review notice window");
  });

  it.each(["suggested", "approved"] as const)("patches %s reminders", async (status) => {
    const document = seedDocument(userA);
    const reminder = seedReminder(document.id, userA, { status });
    // Relative, not a literal date: approved reminders reject past dates, so a
    // fixed date would start failing once it passed.
    const future = new Date(Date.now() + 45 * 86_400_000).toISOString().slice(0, 10);

    const response = await PATCH(jsonRequest({
      title: "Renewal review",
      description: "Review updated renewal language.",
      fire_on: future,
      reminder_time: "09:30",
    }, { method: "PATCH" }), routeContext(reminder.id));

    expect(response.status).toBe(200);
    expect(db().reminders[0]).toMatchObject({
      status,
      title: "Renewal review",
      description: "Review updated renewal language.",
      fire_on: future,
      reminder_time: "09:30",
    });
  });

  it("returns a clean 400, not an unhandled crash, when the PATCH body isn't valid JSON", async () => {
    const document = seedDocument(userA);
    const reminder = seedReminder(document.id, userA, { status: "suggested" });

    const response = await PATCH(
      new Request("http://localhost.test/api/reminders/" + reminder.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: "not json",
      }),
      routeContext(reminder.id)
    );

    expect(response.status).toBe(400);
  });

  it("accepts the shared PATCH contract through the route and rejects payloads outside it", async () => {
    const document = seedDocument(userA);
    const reminder = seedReminder(document.id, userA, { status: "suggested" });
    const future = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);

    const valid = await PATCH(
      jsonRequest({ fire_on: future, reminder_time: "09:30" }, { method: "PATCH" }),
      routeContext(reminder.id)
    );
    expect(valid.status).toBe(200);
    expect(db().reminders[0]).toMatchObject({ fire_on: future, reminder_time: "09:30" });

    // Status changes go through /approve and DELETE, not PATCH.
    const statusChange = await PATCH(jsonRequest({ status: "approved" }, { method: "PATCH" }), routeContext(reminder.id));
    expect(statusChange.status).toBe(400);
    // camelCase fields are not part of the PATCH contract.
    const camelCase = await PATCH(jsonRequest({ fireOn: future }, { method: "PATCH" }), routeContext(reminder.id));
    expect(camelCase.status).toBe(400);
    const empty = await PATCH(jsonRequest({}, { method: "PATCH" }), routeContext(reminder.id));
    expect(empty.status).toBe(400);
    const badTime = await PATCH(jsonRequest({ reminder_time: "25:00" }, { method: "PATCH" }), routeContext(reminder.id));
    expect(badTime.status).toBe(400);

    expect(db().reminders[0].status).toBe("suggested");
  });

  it("returns 409 when patching a sent reminder", async () => {
    const document = seedDocument(userA);
    const reminder = seedReminder(document.id, userA, { status: "sent", title: "Already sent" });

    const response = await PATCH(jsonRequest({ title: "Updated" }, { method: "PATCH" }), routeContext(reminder.id));

    expect(response.status).toBe(409);
    expect(db().reminders[0].title).toBe("Already sent");
  });

  it("rejects editing an approved reminder's date into the past", async () => {
    const document = seedDocument(userA);
    const future = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
    const reminder = seedReminder(document.id, userA, { status: "approved", fire_on: future });

    const response = await PATCH(jsonRequest({ fire_on: "2026-01-05" }, { method: "PATCH" }), routeContext(reminder.id));
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body).toMatchObject({ code: "REMINDER_PAST" });
    expect(db().reminders[0].fire_on).toBe(future);
  });

  it("rejects any edit to an already-past approved reminder unless the same edit moves it forward", async () => {
    const document = seedDocument(userA);
    const reminder = seedReminder(document.id, userA, { status: "approved", fire_on: "2026-01-05" });

    const withoutDateChange = await PATCH(jsonRequest({ title: "Renamed" }, { method: "PATCH" }), routeContext(reminder.id));
    expect(withoutDateChange.status).toBe(409);

    const future = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
    const withDateChange = await PATCH(jsonRequest({ fire_on: future }, { method: "PATCH" }), routeContext(reminder.id));
    expect(withDateChange.status).toBe(200);
    expect(db().reminders[0].fire_on).toBe(future);
  });

  it("still allows editing a suggested reminder's date into the past (approval catches it later)", async () => {
    const document = seedDocument(userA);
    const reminder = seedReminder(document.id, userA, { status: "suggested", fire_on: "2026-11-15" });

    const response = await PATCH(jsonRequest({ fire_on: "2026-01-05" }, { method: "PATCH" }), routeContext(reminder.id));

    expect(response.status).toBe(200);
    expect(db().reminders[0].fire_on).toBe("2026-01-05");
  });

  it("approves suggested reminders and is idempotent for approved reminders with overrides", async () => {
    const document = seedDocument(userA);
    const reminder = seedReminder(document.id, userA, { status: "suggested" });

    const approved = await APPROVE(jsonRequest({ title: "Approved title" }), routeContext(reminder.id));
    const idempotent = await APPROVE(jsonRequest({ description: "Approved again." }), routeContext(reminder.id));

    expect(approved.status).toBe(200);
    expect(idempotent.status).toBe(200);
    expect(db().reminders[0]).toMatchObject({
      status: "approved",
      title: "Approved title",
      description: "Approved again.",
    });
  });

  it("rejects approving a reminder whose fire date is in the past", async () => {
    const document = seedDocument(userA);
    const reminder = seedReminder(document.id, userA, { status: "suggested", fire_on: "2026-01-05" });

    const response = await APPROVE(jsonRequest({}), routeContext(reminder.id));
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body).toMatchObject({ code: "REMINDER_PAST" });
    expect(db().reminders[0].status).toBe("suggested");
  });

  it("approves a past reminder when the same request moves its date into the future", async () => {
    const document = seedDocument(userA);
    const reminder = seedReminder(document.id, userA, { status: "suggested", fire_on: "2026-01-05" });
    const future = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);

    const response = await APPROVE(jsonRequest({ fire_on: future }), routeContext(reminder.id));

    expect(response.status).toBe(200);
    expect(db().reminders[0]).toMatchObject({ status: "approved", fire_on: future });
  });

  it("denies approving another user's reminder via the route's own ownership check", async () => {
    const document = seedDocument(userB);
    const reminder = seedReminder(document.id, userB, { status: "suggested" });

    // Runs with the mock's simulated row-level security turned off, so a 404
    // here can only come from the route's own `.eq("user_id", user.id)`
    // filter, not from the test harness's usual cross-tenant backstop.
    const response = await withoutRlsSimulation(() => APPROVE(jsonRequest({}), routeContext(reminder.id)));

    expect(response.status).toBe(404);
    expect(db().reminders[0].status).toBe("suggested");
  });

  it("still approves reminders with future fire dates", async () => {
    const document = seedDocument(userA);
    const future = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
    const reminder = seedReminder(document.id, userA, { status: "suggested", fire_on: future });

    const response = await APPROVE(jsonRequest({}), routeContext(reminder.id));

    expect(response.status).toBe(200);
    expect(db().reminders[0].status).toBe("approved");
  });

  it("dismisses reminders without deleting the row", async () => {
    const document = seedDocument(userA);
    const reminder = seedReminder(document.id, userA, { status: "approved" });

    const response = await DELETE(new Request("http://localhost.test/api/reminders/" + reminder.id, { method: "DELETE" }), routeContext(reminder.id));

    expect(response.status).toBe(200);
    expect(db().reminders).toHaveLength(1);
    expect(db().reminders[0].status).toBe("ignored");
  });

  it("returns 409 when dismissing a sent reminder", async () => {
    const document = seedDocument(userA);
    const reminder = seedReminder(document.id, userA, { status: "sent" });

    const response = await DELETE(new Request("http://localhost.test/api/reminders/" + reminder.id, { method: "DELETE" }), routeContext(reminder.id));

    expect(response.status).toBe(409);
    expect(db().reminders[0].status).toBe("sent");
  });
});
