import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";

// Testing Library only cleans up by itself when Vitest globals are on. Without
// this, a component left mounted can keep React working after jsdom is gone and
// fail the whole run with "window is not defined".
if (typeof document !== "undefined") {
  const { cleanup } = await import("@testing-library/react");
  afterEach(cleanup);
}
