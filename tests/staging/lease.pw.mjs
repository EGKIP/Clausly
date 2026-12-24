import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { syntheticLease } from "./synthetic-lease.mjs";

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name} before running the staging smoke test.`);
  return value;
}

function stagingOrigin(name) {
  const url = new URL(required(name));
  const hostname = url.hostname.replace(/\.$/, "");
  if (
    url.protocol !== "https:" || url.href !== `${url.origin}/` ||
    /(^|\.)clausly\.app$/i.test(hostname) ||
    hostname === "dbhgexdtnwqnicttghxf.supabase.co"
  ) {
    throw new Error(`${name} must be an HTTPS staging origin outside known production hosts.`);
  }
  return url.origin;
}

function stagingShareUrl(app) {
  const value = process.env.CLAUSLY_SMOKE_VERCEL_SHARE_URL;
  if (!value) return;
  try {
    const url = new URL(value);
    if (url.origin === app && url.pathname === "/" && !url.username &&
        !url.password && !url.hash && [...url.searchParams.keys()].length === 1 &&
        url.searchParams.get("_vercel_share")) return url.href;
  } catch {
    // Do not print the credential, even if URL parsing fails.
  }
  throw new Error("Expected a Vercel share link for the exact staging app origin.");
}

let staging;
let documentId;

async function removeSmokeDocument(request, app) {
  if (!documentId) return;
  const url = `${app}/api/documents/${documentId}`;
  const options = { maxRedirects: 0, timeout: 10_000 };
  const result = await request.delete(url, options);
  expect([200, 404], "disposable document cleanup status").toContain(result.status());
  const detail = await request.get(url, options);
  expect(detail.status(), "deleted document is no longer readable").toBe(404);
  documentId = undefined;
}

// Playwright gives afterEach a separate timeout budget and keeps the
// authenticated context alive until the hook finishes.
test.afterEach(async ({ context }) => {
  if (documentId) await removeSmokeDocument(context.request, staging.app);
});

test.beforeAll(() => {
  if (required("CLAUSLY_SMOKE_CONFIRM") !== "staging-only") {
    throw new Error("Set CLAUSLY_SMOKE_CONFIRM=staging-only for a disposable staging account.");
  }
  const app = stagingOrigin("CLAUSLY_SMOKE_APP_ORIGIN");
  staging = {
    app,
    auth: stagingOrigin("CLAUSLY_SMOKE_SUPABASE_ORIGIN"),
    shareUrl: stagingShareUrl(app),
    email: required("CLAUSLY_SMOKE_EMAIL"),
    password: required("CLAUSLY_SMOKE_PASSWORD"),
  };
});

test("a new lease can be analyzed and its reminder approved", async ({ page, context }) => {
  const { app, auth, shareUrl, email, password } = staging;
  const pdf = syntheticLease();

  // Only the approved staging hosts may receive browser traffic.
  await context.route("**/*", (route) => {
    const origin = new URL(route.request().url()).origin;
    return origin === app || origin === auth ? route.continue() : route.abort();
  });

  await test.step("run the authenticated lease flow", async () => {
    await test.step("sign in with the staging account", async () => {
      if (shareUrl) {
        try {
          // Seed the Vercel access cookie without putting the link in page logs.
          const response = await context.request.get(shareUrl, { maxRedirects: 0, timeout: 15_000 });
          await response.dispose();
        } catch {
          throw new Error("Could not initialize temporary Vercel access for staging.");
        }
      }
      await page.goto(`${app}/login`);
      await page.locator('input[name="email"]').fill(email);
      await page.locator('input[name="password"]').fill(password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page).toHaveURL(/\/dashboard(?:\/overview)?\/?$/, { timeout: 25_000 });
      const profile = await context.request.get(`${app}/api/profile`, { maxRedirects: 0 });
      expect(profile.status(), "staging profile status").toBe(200);
      expect(
        (await profile.json()).email?.toLowerCase() === email.toLowerCase(),
        "signed in as the designated staging account",
      ).toBe(true);
    });

    await test.step("upload a synthetic PDF and wait for real analysis", async () => {
      await page.goto(`${app}/dashboard/documents?upload=1`);
      const dialog = page.getByRole("dialog", { name: "Upload a document" });
      const [upload] = await Promise.all([
        page.waitForResponse((result) =>
          result.url() === `${app}/api/upload` && result.request().method() === "POST"),
        dialog.locator('input[type="file"]').setInputFiles({
          name: `staging-lease-${randomUUID()}.pdf`,
          mimeType: "application/pdf",
          buffer: pdf,
        }),
      ]);
      expect(upload.status(), "PDF upload status").toBe(201);
      const { id } = await upload.json();
      if (typeof id !== "string" || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) {
        throw new Error("Upload did not return a valid document ID.");
      }
      documentId = id;
      await dialog.getByRole("button", { name: "Open document" }).click();
      await expect(page).toHaveURL(`${app}/dashboard/documents/${id}`);
      const readAnalysis = async () => {
        const result = await context.request.get(`${app}/api/documents/${id}`, { maxRedirects: 0 });
        if (!result.ok()) return `HTTP ${result.status()}`;
        const data = await result.json();
        return data.status === "ready" && data.clauses?.length ? "ready with clauses" : data.status;
      };
      await expect.poll(readAnalysis, {
        timeout: 180_000, intervals: [1_000, 3_000, 5_000],
      }).toMatch(/^(ready with clauses|failed)$/);
      expect(await readAnalysis(), "analysis terminal state").toBe("ready with clauses");
    });

    await test.step("approve a generated reminder and verify it persists", async () => {
      const reminders = page.locator("section").filter({
        has: page.getByRole("heading", { name: /^Reminders.*suggested.*approved/i }),
      });
      const approve = reminders.getByRole("button", { name: "Approve", exact: true }).first();
      await expect(approve).toBeEnabled({ timeout: 25_000 });
      const [approval] = await Promise.all([
        page.waitForResponse((result) =>
          result.url().startsWith(`${app}/api/reminders/`) &&
          result.url().endsWith("/approve") && result.request().method() === "POST"),
        approve.click(),
      ]);
      expect(approval.status(), "reminder approval status").toBe(200);
      const { reminder } = await approval.json();
      expect(reminder).toMatchObject({ docId: documentId, status: "approved" });
      await page.reload();
      await expect(page.getByRole("button", { name: /^Approved/ })).toBeVisible();
      const detail = await context.request.get(`${app}/api/documents/${documentId}`, { maxRedirects: 0 });
      expect(detail.status()).toBe(200);
      expect((await detail.json()).reminders).toContainEqual(
        expect.objectContaining({ id: reminder.id, status: "approved" }),
      );
    });
  });

  await test.step("clean up before ending the authenticated session", async () => {
    await removeSmokeDocument(context.request, app);
  });

  await test.step("sign out and verify the protected dashboard", async () => {
    await page.goto(`${app}/dashboard/settings`);
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page).toHaveURL(`${app}/`);
    await page.goto(`${app}/dashboard`);
    await expect(page).toHaveURL(/\/login(?:\?|$)/);
  });
});
