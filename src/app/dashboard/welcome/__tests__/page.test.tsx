import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import WelcomePage from "../page";

const assign = vi.fn();
const fetchMock = vi.fn();

async function renderPage(next?: string | string[]) {
  render(await WelcomePage({ searchParams: Promise.resolve({ next }) }));
}

describe("WelcomePage", () => {
  beforeEach(() => {
    assign.mockReset();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { origin: "https://clausly.test", href: "https://clausly.test/dashboard/welcome", assign },
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  // Leaving without saving gets sent straight back here by the middleware, and a
  // client-side navigation replays the prefetched redirect.
  it.each([
    ["Upload your first document", "/dashboard/documents?upload=1"],
    ["Take me to the dashboard", "/dashboard"],
    ["Skip the tour", "/dashboard/documents"],
  ])("%s saves onboarding, then leaves with a full navigation", async (name, href) => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name }));

    await waitFor(() => expect(assign).toHaveBeenCalledWith(href));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/onboarding/complete",
      expect.objectContaining({ method: "POST" })
    );
  });

  it.each(["Continue to your page", "Skip the tour"])(
    "%s goes on to the page the visitor was sent here from",
    async (name) => {
      fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
      await renderPage("/dashboard/documents/doc-1?clause=c-1");

      fireEvent.click(screen.getByRole("button", { name }));

      await waitFor(() =>
        expect(assign).toHaveBeenCalledWith("/dashboard/documents/doc-1?clause=c-1")
      );
    }
  );

  it.each([
    ["another site", "//evil.test/dashboard"],
    ["a repeated parameter", ["/dashboard/a", "/dashboard/b"]],
  ])("ignores a destination that is %s", async (_label, next) => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
    await renderPage(next);

    fireEvent.click(screen.getByRole("button", { name: "Take me to the dashboard" }));

    await waitFor(() => expect(assign).toHaveBeenCalledWith("/dashboard"));
  });

  it("re-enables the button when the browser restores the page after leaving", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Skip the tour" }));
    await waitFor(() => expect(assign).toHaveBeenCalled());
    expect((screen.getByRole("button", { name: "Saving..." }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent(window, Object.assign(new Event("pageshow"), { persisted: true }));

    expect((screen.getByRole("button", { name: "Skip the tour" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it.each([
    ["a server error", () => Promise.resolve(new Response("{}", { status: 500 }))],
    ["a network failure", () => Promise.reject(new Error("offline"))],
  ])("stays usable and says so after %s", async (_label, respond) => {
    fetchMock.mockImplementation(respond);
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Skip the tour" }));

    expect((await screen.findByRole("alert")).textContent).toContain("didn't save");
    expect(assign).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "Skip the tour" }) as HTMLButtonElement).disabled).toBe(false);
  });
});
