import { describe, expect, it } from "vitest";
import {
  apiErrorBodySchema,
  clientConfigSchema,
  compareVersions,
  formatClientHeader,
  isVersionSupported,
  parseClientHeader,
} from "../index";

describe("client header", () => {
  it("round-trips a valid header", () => {
    const header = formatClientHeader({ platform: "ios", version: "1.2.3" });
    expect(header).toBe("ios/1.2.3");
    expect(parseClientHeader(header)).toEqual({ platform: "ios", version: "1.2.3" });
    expect(parseClientHeader(" android/0.10.0 ")).toEqual({ platform: "android", version: "0.10.0" });
  });

  it("returns null for missing or malformed headers", () => {
    for (const value of [null, undefined, "", "ios", "ios/", "ios/1.2", "ios/1.2.3-beta", "ios/01.2.3", "web/1.0.0", "IOS/1.0.0", "ios/1.0.0 extra"]) {
      expect(parseClientHeader(value), String(value)).toBeNull();
    }
  });
});

describe("version comparison", () => {
  it("compares numerically, not lexically", () => {
    expect(compareVersions("1.10.0", "1.9.0")).toBeGreaterThan(0);
    expect(compareVersions("1.0.0", "1.0.0")).toBe(0);
    expect(compareVersions("0.9.9", "1.0.0")).toBeLessThan(0);
    expect(isVersionSupported("1.2.0", "1.2.0")).toBe(true);
    expect(isVersionSupported("1.1.9", "1.2.0")).toBe(false);
  });
});

describe("response schemas", () => {
  it("validates the client-config shape strictly", () => {
    expect(clientConfigSchema.safeParse({ minSupportedVersion: "1.0.0", client: null, upgradeRequired: false }).success).toBe(true);
    expect(clientConfigSchema.safeParse({ minSupportedVersion: "1.0", client: null, upgradeRequired: false }).success).toBe(false);
    expect(clientConfigSchema.safeParse({ minSupportedVersion: "1.0.0", client: null, upgradeRequired: false, extra: 1 }).success).toBe(false);
  });

  it("accepts the routes' error bodies, including extra fields", () => {
    expect(apiErrorBodySchema.parse({ error: "Nope.", code: "REMINDER_PAST" }).code).toBe("REMINDER_PAST");
    expect(apiErrorBodySchema.parse({ error: "Bad.", issues: [{ path: "fire_on", message: "x" }], reminder: {} }).issues).toHaveLength(1);
    expect(apiErrorBodySchema.safeParse({ message: "no error key" }).success).toBe(false);
  });
});
