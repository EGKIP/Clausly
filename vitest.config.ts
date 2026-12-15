import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  esbuild: {
    jsx: "automatic",
  },
  test: {
    environment: "jsdom",
    setupFiles: ["tests/setup.ts"],
    // mobile/ has its own test runner (jest-expo); packages/* run their own
    // tests, which `npm test` calls after the web suite.
    exclude: ["**/node_modules/**", "mobile/**", "packages/**"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      "server-only": path.resolve(__dirname, "tests/helpers/server-only.ts"),
    },
  },
});
