import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Next.js only compiles middleware that sits next to the app directory. With
// `src/app`, a root-level `middleware.ts` is silently ignored: no dashboard
// sign-in redirect, no onboarding redirect, no OAuth code forwarding, and no
// Supabase session refresh. Keep the file in `src/`.
describe("middleware location", () => {
  const root = path.resolve(__dirname, "../..");

  it("lives in src/ alongside src/app", () => {
    expect(existsSync(path.join(root, "src/app"))).toBe(true);
    expect(existsSync(path.join(root, "src/middleware.ts"))).toBe(true);
  });

  it("has no root-level copy that Next.js would ignore", () => {
    expect(existsSync(path.join(root, "middleware.ts"))).toBe(false);
    expect(existsSync(path.join(root, "middleware.js"))).toBe(false);
  });
});
