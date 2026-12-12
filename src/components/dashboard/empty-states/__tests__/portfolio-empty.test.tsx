import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PortfolioEmptyState } from "../portfolio-empty";

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => router,
}));

describe("PortfolioEmptyState sample data", () => {
  beforeEach(() => {
    router.refresh.mockClear();
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("re-enables the button and shows an error when the network request fails", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError("Failed to fetch"));

    render(<PortfolioEmptyState />);
    fireEvent.click(screen.getByRole("button", { name: /try with sample data/i }));

    expect(await screen.findByText(/could not seed demo data\. check your connection/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /try with sample data/i })).not.toBeDisabled();
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("refreshes the page after seeding succeeds", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));

    render(<PortfolioEmptyState />);
    fireEvent.click(screen.getByRole("button", { name: /try with sample data/i }));

    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });
});
