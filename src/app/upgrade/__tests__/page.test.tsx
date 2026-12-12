import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import UpgradePage from "../page";

describe("UpgradePage checkout", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("re-enables the button and shows an error when the network request fails", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError("Failed to fetch"));

    render(<UpgradePage />);
    fireEvent.click(screen.getByRole("button", { name: /upgrade with stripe/i }));

    expect(await screen.findByText(/checkout could not be started\. check your connection/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /upgrade with stripe/i })).not.toBeDisabled();
  });

  it("shows the server error when checkout is refused", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ error: "Billing is not configured." }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    }));

    render(<UpgradePage />);
    fireEvent.click(screen.getByRole("button", { name: /upgrade with stripe/i }));

    expect(await screen.findByText("Billing is not configured.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: /upgrade with stripe/i })).not.toBeDisabled());
  });
});
