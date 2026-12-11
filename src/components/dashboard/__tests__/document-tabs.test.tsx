import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import * as React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { DocumentTabs } from "../document-view";

type Tab = React.ComponentProps<typeof DocumentTabs>["active"];

function Harness({ initial = "summary" }: { initial?: Tab }) {
  const [tab, setTab] = React.useState<Tab>(initial);
  return <DocumentTabs active={tab} onChange={setTab} />;
}

describe("DocumentTabs", () => {
  afterEach(cleanup);

  it("exposes the sections as tabs with the active one selected", () => {
    render(<Harness />);
    expect(screen.getByRole("tablist", { name: "Document sections" })).toBeTruthy();
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual(["Summary", "Clauses", "Dates", "Reminders", "Ask Clausly"]);
    expect(screen.getByRole("tab", { name: "Summary" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tab", { name: "Summary" }).getAttribute("aria-controls")).toBe("doc-panel-summary");
    expect(screen.getByRole("tab", { name: "Dates" }).getAttribute("aria-selected")).toBe("false");
    expect(screen.getByRole("tab", { name: "Dates" }).tabIndex).toBe(-1);
  });

  it("moves selection on click", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("tab", { name: "Dates" }));
    expect(screen.getByRole("tab", { name: "Dates" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tab", { name: "Summary" }).getAttribute("aria-selected")).toBe("false");
  });

  it("supports arrow, Home and End keys and moves focus with selection", () => {
    render(<Harness />);
    const list = screen.getByRole("tablist");
    fireEvent.keyDown(list, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Clauses" }).getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Clauses" }));
    fireEvent.keyDown(list, { key: "ArrowLeft" });
    fireEvent.keyDown(list, { key: "ArrowLeft" });
    expect(screen.getByRole("tab", { name: "Ask Clausly" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(list, { key: "Home" });
    expect(screen.getByRole("tab", { name: "Summary" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(list, { key: "End" });
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Ask Clausly" }));
  });
});
