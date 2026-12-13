import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AskPanel } from "../document-view";
import { PortfolioAsk } from "../portfolio-ask";

const fetchMock = vi.fn();

function sse(name: string, data: unknown) {
  return `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
}

// Minimal streamed Response: only what the Ask clients read (ok + body.getReader()).
function streamResponse(frames: string[], options: { throwAtEnd?: boolean } = {}) {
  const encoder = new TextEncoder();
  const queue = frames.map((frame) => encoder.encode(frame));
  return Promise.resolve({
    ok: true,
    status: 200,
    json: async () => ({}),
    body: {
      getReader: () => ({
        read: async () => {
          const value = queue.shift();
          if (value) return { done: false, value };
          if (options.throwAtEnd) throw new TypeError("network error");
          return { done: true, value: undefined };
        },
      }),
    },
  });
}

function routeFetch(askPath: string, askResponse: () => Promise<unknown>) {
  fetchMock.mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes(askPath) && init?.method === "POST") return askResponse();
    if (url.includes("/api/conversations")) {
      return Promise.resolve({ ok: true, status: 200, json: async () => ({ conversations: [] }) });
    }
    return Promise.resolve({ ok: false, status: 404, json: async () => ({}) });
  });
}

const citation = { chunkId: "chunk-1", pageNumber: 2, snippet: "Either party may terminate on 30 days notice." };

const cases = [
  {
    name: "AskPanel",
    askPath: "/api/documents/doc-1/ask",
    placeholder: "Ask anything about this document…",
    renderPanel: () => render(<AskPanel docId="doc-1" docTitle="Lease" />),
  },
  {
    name: "PortfolioAsk",
    askPath: "/api/ask/portfolio",
    placeholder: "Ask a portfolio-wide question...",
    renderPanel: () => render(<PortfolioAsk />),
  },
];

describe.each(cases)("$name streamed answer failures", ({ askPath, placeholder, renderPanel }) => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  async function ask() {
    renderPanel();
    const input = screen.getByPlaceholderText(placeholder);
    fireEvent.change(input, { target: { value: "Can I terminate early?" } });
    fireEvent.submit(input.closest("form") as HTMLFormElement);
  }

  it("drops the empty answer bubble when the server sends an error before any text", async () => {
    routeFetch(askPath, () => streamResponse([
      sse("citations", { citations: [citation] }),
      sse("error", { message: "Ask Clausly could not answer that yet." }),
    ]));

    await ask();

    expect(await screen.findByText("Ask Clausly could not answer that yet.")).toBeInTheDocument();
    expect(screen.getAllByText("Can I terminate early?").length).toBeGreaterThan(0);
    // No answer was produced, so no "Clausly" reply with orphaned source excerpts.
    expect(screen.queryByText(citation.snippet)).not.toBeInTheDocument();
    expect(screen.queryByText("Clausly")).not.toBeInTheDocument();
  });

  it("drops the empty answer bubble when the connection fails mid-stream", async () => {
    routeFetch(askPath, () => streamResponse([sse("citations", { citations: [citation] })], { throwAtEnd: true }));

    await ask();

    expect(await screen.findByText(/could not answer that yet/)).toBeInTheDocument();
    expect(screen.queryByText(citation.snippet)).not.toBeInTheDocument();
    expect(screen.queryByText("Clausly")).not.toBeInTheDocument();
  });

  it("flags an answer that stopped without finishing instead of showing it as complete", async () => {
    routeFetch(askPath, () => streamResponse([
      sse("citations", { citations: [citation] }),
      sse("token", { text: "You can terminate with" }),
    ]));

    await ask();

    expect(await screen.findByText(/answer was cut off/i)).toBeInTheDocument();
    // The partial text the user already saw stays visible.
    expect(screen.getByText(/You can terminate with/)).toBeInTheDocument();
  });

  it("shows a completed answer without an error", async () => {
    routeFetch(askPath, () => streamResponse([
      sse("citations", { citations: [citation] }),
      sse("token", { text: "Yes, with 30 days notice." }),
      sse("done", {}),
    ]));

    await ask();

    expect(await screen.findByText(/Yes, with 30 days notice\./)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/could not answer|cut off/i)).not.toBeInTheDocument());
  });
});
