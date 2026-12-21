import { clientConfigSchema } from "@clausly/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "../route";

vi.mock("@/lib/client/version-policy", () => ({ MIN_SUPPORTED_CLIENT_VERSION: "1.2.0" }));

function request(headers: Record<string, string> = {}) {
  return new Request("http://localhost.test/api/client-config", { headers });
}

describe("GET /api/client-config", () => {
  afterEach(() => vi.restoreAllMocks());

  it("returns the minimum version without auth and without a client header", async () => {
    const response = await GET(request());
    const body = clientConfigSchema.parse(await response.json());

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({ minSupportedVersion: "1.2.0", client: null, upgradeRequired: false });
  });

  it("flags an outdated client and passes a current one", async () => {
    const old = clientConfigSchema.parse(await (await GET(request({ "X-Clausly-Client": "ios/1.1.9" }))).json());
    expect(old).toMatchObject({ client: { platform: "ios", version: "1.1.9" }, upgradeRequired: true });

    const current = clientConfigSchema.parse(await (await GET(request({ "x-clausly-client": "ios/1.10.0" }))).json());
    expect(current).toMatchObject({ client: { platform: "ios", version: "1.10.0" }, upgradeRequired: false });
  });

  it("treats a malformed header as no client rather than failing", async () => {
    const response = await GET(request({ "X-Clausly-Client": "ios/beta" }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ client: null, upgradeRequired: false });
  });
});
