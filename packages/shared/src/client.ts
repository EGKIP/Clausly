// How native clients identify themselves and learn whether they must upgrade.
import { z } from "zod";

/** Header every native client sends, e.g. `X-Clausly-Client: ios/1.2.0`. */
export const CLIENT_HEADER = "X-Clausly-Client";

export const clientPlatformSchema = z.enum(["ios", "android"]);
export type ClientPlatform = z.infer<typeof clientPlatformSchema>;

const VERSION_PATTERN = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;

/** MAJOR.MINOR.PATCH, digits only (no pre-release or build suffix). */
export const clientVersionSchema = z.string().regex(VERSION_PATTERN, "Expected a MAJOR.MINOR.PATCH version.");

export type ClientInfo = { platform: ClientPlatform; version: string };

export function formatClientHeader(info: ClientInfo): string {
  return `${info.platform}/${info.version}`;
}

/** Parses an `X-Clausly-Client` value. Returns null for a missing or malformed header. */
export function parseClientHeader(value: string | null | undefined): ClientInfo | null {
  if (!value) return null;
  const match = /^([a-z]+)\/(\S+)$/.exec(value.trim());
  if (!match) return null;
  const platform = clientPlatformSchema.safeParse(match[1]);
  const version = clientVersionSchema.safeParse(match[2]);
  if (!platform.success || !version.success) return null;
  return { platform: platform.data, version: version.data };
}

/** Negative when a < b, zero when equal, positive when a > b. Both must be valid versions. */
export function compareVersions(a: string, b: string): number {
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  for (let index = 0; index < 3; index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

export function isVersionSupported(version: string, minSupportedVersion: string): boolean {
  return compareVersions(version, minSupportedVersion) >= 0;
}

/** Response of `GET /api/client-config`. */
export const clientConfigSchema = z.object({
  minSupportedVersion: clientVersionSchema,
  /** The caller as parsed from its `X-Clausly-Client` header, or null without one. */
  client: z.object({ platform: clientPlatformSchema, version: clientVersionSchema }).nullable(),
  /** True only when the caller sent a valid header with a version below the minimum. */
  upgradeRequired: z.boolean(),
}).strict();
export type ClientConfig = z.infer<typeof clientConfigSchema>;

/** Error body the API routes return: `{ error, code?, issues? }`. */
export const apiErrorBodySchema = z.object({
  error: z.string(),
  code: z.string().optional(),
  issues: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
});
export type ApiErrorBody = z.infer<typeof apiErrorBodySchema>;
