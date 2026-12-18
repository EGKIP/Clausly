import { describe, expect, it } from "vitest";
import * as shared from "../index";

describe("@clausly/shared entry point", () => {
  it("exports the contract version", () => {
    expect(shared.SHARED_CONTRACT_VERSION).toBe(1);
  });
});
