import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/staging",
  testMatch: "**/*.pw.mjs",
  timeout: 300_000,
  workers: 1,
  retries: 0,
  reporter: "line",
  use: {
    ...devices["Desktop Chrome"],
    serviceWorkers: "block",
  },
});
