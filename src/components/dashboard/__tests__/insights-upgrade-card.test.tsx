import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InsightsUpgradeCard } from "../insights-upgrade-card";

describe("InsightsUpgradeCard checkout", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("re-enables the button and shows an error when the network request fails", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError("Failed to fetch"));

    render(<InsightsUpgradeCard />);
    fireEvent.click(screen.getByRole("button", { name: /upgrade to pro/i }));

    expect(await screen.findByText(/checkout could not be started\. check your connection/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /upgrade to pro/i })).not.toBeDisabled();
  });
});
