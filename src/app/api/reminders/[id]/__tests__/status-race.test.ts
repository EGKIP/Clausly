import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createSupabaseClient, db, jsonRequest, resetSupabaseMock, routeContext, seedDocument, seedReminder, userA } from "@/../tests/helpers/supabase";

// Runs `afterRead` right after the route's first `reminders` read resolves,
// simulating the email dispatcher sending the reminder between the route's
// status check and its write.
let afterRead: (() => void) | null = null;

// The shared helper registers its own module mock, so this one is applied with
// doMock and the routes are imported afterwards.
vi.doMock("@/lib/supabase/server", () => ({
  createClient: async () => {
    const client = createSupabaseClient();
    const from = client.from.bind(client);
    let readDone = false;
    return {
      ...client,
      from(table: Parameters<typeof from>[0]) {
        const query = from(table);
        if (table !== "reminders") return query;
        const single = query.single.bind(query);
        query.single = async () => {
          const result = await single();
          if (!readDone) {
            readDone = true;
            afterRead?.();
          }
          return result;
        };
        return query;
      },
    };
  },
}));

let PATCH: typeof import("../route").PATCH;
let DELETE: typeof import("../route").DELETE;
let APPROVE: typeof import("../approve/route").POST;

beforeAll(async () => {
  ({ PATCH, DELETE } = await import("../route"));
  ({ POST: APPROVE } = await import("../approve/route"));
});

const future = () => new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);

function markSent(id: string) {
  return () => {
    const row = db().reminders.find((reminder) => reminder.id === id);
    if (row) {
      row.status = "sent";
      row.sent_at = new Date().toISOString();
    }
  };
}

describe("reminder writes racing the email dispatcher", () => {
  beforeEach(() => {
    resetSupabaseMock(userA);
    afterRead = null;
  });

  it("does not flip a reminder that was sent mid-approval back to approved", async () => {
    const document = seedDocument(userA);
    const reminder = seedReminder(document.id, userA, { status: "approved", fire_on: future() });
    afterRead = markSent(reminder.id);

    const response = await APPROVE(jsonRequest({ title: "Renamed" }), routeContext(reminder.id));

    expect(response.status).toBe(409);
    expect(db().reminders[0]).toMatchObject({ status: "sent", title: "Review notice window" });
  });

  it("does not edit a reminder that was sent mid-edit", async () => {
    const document = seedDocument(userA);
    const reminder = seedReminder(document.id, userA, { status: "approved", fire_on: future() });
    afterRead = markSent(reminder.id);

    const response = await PATCH(jsonRequest({ title: "Renamed" }, { method: "PATCH" }), routeContext(reminder.id));

    expect(response.status).toBe(409);
    expect(db().reminders[0]).toMatchObject({ status: "sent", title: "Review notice window" });
  });

  it("does not dismiss a reminder that was sent mid-dismissal", async () => {
    const document = seedDocument(userA);
    const reminder = seedReminder(document.id, userA, { status: "approved", fire_on: future() });
    afterRead = markSent(reminder.id);

    const response = await DELETE(
      new Request("http://localhost.test/api/reminders/" + reminder.id, { method: "DELETE" }),
      routeContext(reminder.id)
    );

    expect(response.status).toBe(409);
    expect(db().reminders[0].status).toBe("sent");
  });

  it("still approves, edits and dismisses when nothing changes in between", async () => {
    const document = seedDocument(userA);
    const reminder = seedReminder(document.id, userA, { status: "suggested", fire_on: future() });
    const path = "http://localhost.test/api/reminders/" + reminder.id;

    expect((await PATCH(jsonRequest({ title: "Renamed" }, { method: "PATCH" }), routeContext(reminder.id))).status).toBe(200);
    expect((await APPROVE(jsonRequest({}), routeContext(reminder.id))).status).toBe(200);
    expect(db().reminders[0]).toMatchObject({ status: "approved", title: "Renamed" });
    expect((await DELETE(new Request(path, { method: "DELETE" }), routeContext(reminder.id))).status).toBe(200);
    expect(db().reminders[0].status).toBe("ignored");
  });
});
