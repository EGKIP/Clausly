import { describe, expect, it } from "vitest";
import { CLIENT_HEADER, clientHeaderValue } from "../index";

describe("@clausly/shared", () => {
  it("names the client header", () => {
    expect(CLIENT_HEADER).toBe("X-Clausly-Client");
  });

  it("formats the client header value as platform/version", () => {
    expect(clientHeaderValue("ios", " 1.2.0 ")).toBe("ios/1.2.0");
  });

  it("rejects an empty version", () => {
    expect(() => clientHeaderValue("ios", "  ")).toThrow("Client version is required.");
  });
});
