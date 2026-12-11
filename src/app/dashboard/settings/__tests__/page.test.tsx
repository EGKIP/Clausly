import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SettingsPage from "../page";

vi.mock("@/lib/auth/actions", () => ({ signOut: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const profile = {
  displayName: "Ada Lovelace",
  email: "ada@clausly.app",
  mockMode: false,
  notificationPreferences: { email: true },
  plan: "free" as const,
  usage: { documents: { current: 1, limit: 5 } },
};

describe("SettingsPage", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/settings/notifications")) {
        return new Response(JSON.stringify({ preferences: { email: true, reminders: true, weeklyDigest: true }, plan: "free" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify(profile), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("closes the delete-account confirmation on Escape", async () => {
    render(<SettingsPage />);
    await waitFor(() => expect(screen.getByDisplayValue("Ada Lovelace")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /delete account/i }));
    expect(screen.getByRole("heading", { name: "Delete account" })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });

    expect(screen.queryByRole("heading", { name: "Delete account" })).not.toBeInTheDocument();
  });

  it("closes the delete-account confirmation on backdrop click", async () => {
    render(<SettingsPage />);
    await waitFor(() => expect(screen.getByDisplayValue("Ada Lovelace")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /delete account/i }));
    const heading = screen.getByRole("heading", { name: "Delete account" });

    const backdrop = heading.closest("form")?.parentElement as HTMLElement;
    fireEvent.mouseDown(backdrop);

    expect(screen.queryByRole("heading", { name: "Delete account" })).not.toBeInTheDocument();
  });

  it("exposes the delete-account confirmation as an accessible dialog with focus inside it", async () => {
    render(<SettingsPage />);
    await waitFor(() => expect(screen.getByDisplayValue("Ada Lovelace")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /delete account/i }));

    const dialog = screen.getByRole("dialog", { name: "Delete account" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("traps Tab focus inside the delete-account confirmation", async () => {
    render(<SettingsPage />);
    await waitFor(() => expect(screen.getByDisplayValue("Ada Lovelace")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /delete account/i }));
    const dialog = screen.getByRole("dialog", { name: "Delete account" });
    const focusable = dialog.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    last.focus();
    fireEvent.keyDown(window, { key: "Tab" });
    expect(document.activeElement).toBe(first);

    first.focus();
    fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it("shows a retry banner instead of falsely claiming mock mode when the profile fetch fails", async () => {
    let profileCalls = 0;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/settings/notifications")) {
        return new Response(JSON.stringify({ preferences: { email: true, reminders: true, weeklyDigest: true }, plan: "free" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      profileCalls += 1;
      return new Response(JSON.stringify({ error: "boom" }), { status: 500 });
    }));

    render(<SettingsPage />);

    expect(await screen.findByText(/couldn't load your profile/i)).toBeInTheDocument();
    expect(screen.queryByText(/mock mode: connect supabase/i)).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("Demo User")).toBeDisabled();
    expect(screen.getByRole("button", { name: /save profile/i })).toBeDisabled();
    expect(profileCalls).toBe(1);
  });

  it("retries the profile fetch and clears the error banner on success", async () => {
    let profileCalls = 0;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/settings/notifications")) {
        return new Response(JSON.stringify({ preferences: { email: true, reminders: true, weeklyDigest: true }, plan: "free" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      profileCalls += 1;
      if (profileCalls === 1) {
        return new Response(JSON.stringify({ error: "boom" }), { status: 500 });
      }
      return new Response(JSON.stringify(profile), { status: 200, headers: { "Content-Type": "application/json" } });
    }));

    render(<SettingsPage />);
    await screen.findByText(/couldn't load your profile/i);

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    await waitFor(() => expect(screen.getByDisplayValue("Ada Lovelace")).toBeInTheDocument());
    expect(screen.queryByText(/couldn't load your profile/i)).not.toBeInTheDocument();
  });
  describe("network failures", () => {
    function stubFetchFailing(method: string) {
      vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input.toString();
        if ((init?.method ?? "GET") === method) throw new TypeError("Failed to fetch");
        if (url.includes("/api/settings/notifications")) {
          return new Response(JSON.stringify({ preferences: { email: true, reminders: true, weeklyDigest: true }, plan: "free" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify(profile), { status: 200, headers: { "Content-Type": "application/json" } });
      }));
    }

    it("restores the name and re-enables Save when the profile save cannot reach the server", async () => {
      stubFetchFailing("PATCH");
      render(<SettingsPage />);
      const input = await screen.findByDisplayValue("Ada Lovelace");

      fireEvent.change(input, { target: { value: "Ada King" } });
      fireEvent.click(screen.getByRole("button", { name: /save profile/i }));

      expect(await screen.findByText(/profile could not be saved/i)).toBeInTheDocument();
      expect(screen.getByDisplayValue("Ada Lovelace")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /save profile/i })).toBeEnabled();
    });

    it("lets the delete dialog close again when the delete request cannot reach the server", async () => {
      stubFetchFailing("DELETE");
      render(<SettingsPage />);
      await screen.findByDisplayValue("Ada Lovelace");

      fireEvent.click(screen.getByRole("button", { name: /delete account/i }));
      fireEvent.change(screen.getByPlaceholderText(profile.email), { target: { value: profile.email } });
      fireEvent.click(screen.getByRole("button", { name: /delete permanently/i }));

      expect(await screen.findByText(/account could not be deleted/i)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /delete permanently/i })).toBeEnabled();

      fireEvent.keyDown(window, { key: "Escape" });
      expect(screen.queryByRole("heading", { name: "Delete account" })).not.toBeInTheDocument();
    });

    it("re-enables the upgrade button when checkout cannot reach the server", async () => {
      stubFetchFailing("POST");
      render(<SettingsPage />);
      await screen.findByDisplayValue("Ada Lovelace");

      fireEvent.click(screen.getByRole("button", { name: /upgrade to pro/i }));

      expect(await screen.findByText(/checkout could not be started/i)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /upgrade to pro/i })).toBeEnabled();
    });
  });
});
