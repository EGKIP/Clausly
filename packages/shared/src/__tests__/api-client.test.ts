import { describe, expect, it } from "vitest";
import { ApiError, createApiClient, type FetchLike } from "../index";

type Call = { url: string; method: string; headers: Record<string, string>; body?: string };

function fakeFetch(status: number, body: string) {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, ...init });
    return { status, ok: status >= 200 && status < 300, text: async () => body };
  };
  return { fetch, calls };
}

const client = { platform: "ios", version: "1.0.0" } as const;

describe("createApiClient", () => {
  it("sends the client header, bearer token and JSON body", async () => {
    const { fetch, calls } = fakeFetch(200, JSON.stringify({ reminder: { id: "r1" } }));
    const api = createApiClient({ baseUrl: "https://staging.example/", client, getAccessToken: async () => "token-123", fetch });

    await api.updateReminder("r1", { fire_on: "2027-01-15", reminder_time: "09:30" });

    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      url: "https://staging.example/api/reminders/r1",
      method: "PATCH",
      body: JSON.stringify({ fire_on: "2027-01-15", reminder_time: "09:30" }),
    });
    expect(calls[0].headers).toMatchObject({
      "X-Clausly-Client": "ios/1.0.0",
      Authorization: "Bearer token-123",
      "Content-Type": "application/json",
    });
  });

  it("omits Authorization when signed out and Content-Type without a body", async () => {
    const { fetch, calls } = fakeFetch(200, JSON.stringify({ minSupportedVersion: "0.0.0", client: null, upgradeRequired: false }));
    const api = createApiClient({ baseUrl: "https://staging.example", client, getAccessToken: () => null, fetch });

    await api.getClientConfig();

    expect(calls[0].headers.Authorization).toBeUndefined();
    expect(calls[0].headers["Content-Type"]).toBeUndefined();
    expect(calls[0].body).toBeUndefined();
  });

  it("throws ApiError with the route's status, code and issues", async () => {
    const { fetch } = fakeFetch(409, JSON.stringify({ error: "Already passed.", code: "REMINDER_PAST" }));
    const api = createApiClient({ baseUrl: "https://staging.example", client, getAccessToken: () => "t", fetch });

    const error = await api.approveReminder("r1").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, code: "REMINDER_PAST", message: "Already passed." });
  });

  it("turns a non-JSON error body (e.g. a platform 413) into a generic ApiError", async () => {
    const { fetch } = fakeFetch(413, "Request Entity Too Large");
    const api = createApiClient({ baseUrl: "https://staging.example", client, getAccessToken: () => "t", fetch });

    await expect(api.request("/api/upload", { method: "POST", body: {} })).rejects.toMatchObject({
      status: 413,
      code: undefined,
      message: "Request failed with status 413.",
    });
  });

  it("rejects a success response that does not match the expected schema", async () => {
    const { fetch } = fakeFetch(200, JSON.stringify({ minSupportedVersion: "latest" }));
    const api = createApiClient({ baseUrl: "https://staging.example", client, getAccessToken: () => null, fetch });

    await expect(api.getClientConfig()).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });

  it("refuses paths outside /api/ and encodes ids", async () => {
    const { fetch, calls } = fakeFetch(200, "{}");
    const api = createApiClient({ baseUrl: "https://staging.example", client, getAccessToken: () => null, fetch });

    await expect(api.request("https://elsewhere.example/api/x")).rejects.toThrow(/must start with \/api\//);
    await api.updateReminder("../documents/x", { title: "t" });
    expect(calls[0].url).toBe("https://staging.example/api/reminders/..%2Fdocuments%2Fx");
  });
});
