// Typed fetch wrapper for the Clausly API, used by the mobile app. Auth is a
// Supabase access token sent as `Authorization: Bearer` (ADR-0003). Kept free
// of DOM and Node types: callers may inject `fetch`, otherwise the runtime's
// global one is used (React Native and modern browsers both provide it).
import type { z } from "zod";
import {
  apiErrorBodySchema,
  CLIENT_HEADER,
  clientConfigSchema,
  formatClientHeader,
  type ApiErrorBody,
  type ClientConfig,
  type ClientInfo,
} from "./client";
import type { reminderApproveSchema, reminderPatchLifecycleSchema } from "./reminders";
import { profileResponseSchema, type ProfilePatch } from "./profile";

/** The subset of `fetch` the client needs. */
export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string }
) => Promise<{ status: number; ok: boolean; text(): Promise<string> }>;

export type ApiClientOptions = {
  /** Origin of the Clausly web app, e.g. `https://clausly.app`. */
  baseUrl: string;
  /** Identifies the caller in the `X-Clausly-Client` header. */
  client: ClientInfo;
  /** Returns the current Supabase access token, or null when signed out. */
  getAccessToken: () => Promise<string | null> | string | null;
  fetch?: FetchLike;
};

export class ApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly issues: ApiErrorBody["issues"];

  constructor(status: number, body: ApiErrorBody) {
    super(body.error);
    this.name = "ApiError";
    this.status = status;
    this.code = body.code;
    this.issues = body.issues;
  }
}

type RequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
};

export type ReminderPatch = z.input<typeof reminderPatchLifecycleSchema>;
export type ReminderApproval = z.input<typeof reminderApproveSchema>;

export function createApiClient(options: ApiClientOptions) {
  const baseUrl = options.baseUrl.replace(/\/+$/, "");
  const clientHeader = formatClientHeader(options.client);

  function resolveFetch(): FetchLike {
    const fetchImpl = options.fetch ?? (globalThis as { fetch?: FetchLike }).fetch;
    if (!fetchImpl) throw new Error("No fetch implementation available.");
    return fetchImpl;
  }

  async function request<T = unknown>(path: string, init: RequestOptions = {}, schema?: z.ZodType<T>): Promise<T> {
    if (!path.startsWith("/api/")) throw new Error(`API paths must start with /api/: ${path}`);

    const headers: Record<string, string> = { Accept: "application/json", [CLIENT_HEADER]: clientHeader };
    const token = await options.getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    let body: string | undefined;
    if (init.body !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(init.body);
    }

    const response = await resolveFetch()(`${baseUrl}${path}`, { method: init.method ?? "GET", headers, body });
    const text = await response.text();
    let json: unknown = undefined;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = undefined;
      }
    }

    if (!response.ok) {
      const parsed = apiErrorBodySchema.safeParse(json);
      throw new ApiError(
        response.status,
        parsed.success ? parsed.data : { error: `Request failed with status ${response.status}.` }
      );
    }
    if (json === undefined && text) {
      throw new ApiError(response.status, { error: "The server returned a response that is not JSON.", code: "INVALID_RESPONSE" });
    }
    if (!schema) return json as T;
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      throw new ApiError(response.status, { error: "The server response did not match the expected shape.", code: "INVALID_RESPONSE" });
    }
    return parsed.data;
  }

  return {
    request,
    getClientConfig: (): Promise<ClientConfig> => request("/api/client-config", {}, clientConfigSchema),
    getProfile: () => request("/api/profile", {}, profileResponseSchema),
    updateProfile: (patch: ProfilePatch) =>
      request("/api/profile", { method: "PATCH", body: patch }, profileResponseSchema),
    updateReminder: (id: string, patch: ReminderPatch) =>
      request(`/api/reminders/${encodeURIComponent(id)}`, { method: "PATCH", body: patch }),
    approveReminder: (id: string, overrides: ReminderApproval = {}) =>
      request(`/api/reminders/${encodeURIComponent(id)}/approve`, { method: "POST", body: overrides }),
    /** Ignores a reminder. The server keeps it as "ignored"; it cannot be approved again. */
    dismissReminder: (id: string) => request(`/api/reminders/${encodeURIComponent(id)}`, { method: "DELETE" }),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
