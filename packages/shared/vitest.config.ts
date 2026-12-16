import { defineConfig } from "vitest/config";

// Own config so `npm test -w @clausly/shared` doesn't pick up the web app's
// jsdom setup. Shared code must run without a DOM.
export default defineConfig({
  test: {
    environment: "node",
  },
});
