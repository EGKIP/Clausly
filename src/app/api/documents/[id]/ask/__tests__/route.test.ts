import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createSupabaseClient,
  db,
  jsonRequest,
  resetSupabaseMock,
  routeContext,
  seedConversation,
  seedDocument,
  seedDocumentChunk,
  seedMessage,
  seedStoredPdf,
  seedUsageMetric,
  setSupabaseUser,
  storageCalls,
  userA,
  userB,
} from "@/../tests/helpers/supabase";

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => createSupabaseClient() }));
vi.mock("@/lib/ai/pdf-text", () => ({
  extractPdfTextWithOcr: vi.fn(),
}));

import { extractPdfTextWithOcr } from "@/lib/ai/pdf-text";
import { POST } from "../route";

const extractPdfTextWithOcrMock = vi.mocked(extractPdfTextWithOcr);

describe("POST /api/documents/[id]/ask", () => {
  beforeEach(() => {
    resetSupabaseMock(userA);
    extractPdfTextWithOcrMock.mockReset();
  });

  it("returns 401 when unauthenticated", async () => {
    setSupabaseUser(null);

    const response = await POST(jsonRequest({ question: "What is the rent?" }), routeContext("missing"));

    expect(response.status).toBe(401);
  });

  it("returns 404 when the document belongs to another user", async () => {
    const document = seedDocument(userB, { status: "ready" });

    const response = await POST(jsonRequest({ question: "What is the rent?" }), routeContext(document.id));

    expect(response.status).toBe(404);
  });

  it("returns 400 for an invalid body", async () => {
    const document = seedDocument(userA, { status: "ready" });

    const response = await POST(jsonRequest({ question: "no" }), routeContext(document.id));
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error).toBe("Invalid question.");
  });

  it("returns 409 when the document is not ready", async () => {
    const document = seedDocument(userA, { status: "analyzing" });

    const response = await POST(jsonRequest({ question: "What is the rent?" }), routeContext(document.id));
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body).toEqual({ error: "Document is not ready yet.", code: "DOC_NOT_READY" });
  });

  it("returns 409 when chunks are missing and inline reindexing fails", async () => {
    // No stored PDF seeded, so the recovery download fails and the index
    // stays empty.
    const document = seedDocument(userA, { status: "ready" });

    const response = await POST(jsonRequest({ question: "What is the rent?" }), routeContext(document.id));
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body).toMatchObject({ code: "DOC_NOT_INDEXED" });
    expect(body.error).toContain("couldn't be indexed");
    expect(db().qa_conversations).toEqual([]);
    expect(db().qa_messages).toEqual([]);
  });

  it("rebuilds the index inline and answers when a ready document has no chunks", async () => {
    const document = seedDocument(userA, { status: "ready" });
    seedStoredPdf(document.storage_path);
    extractPdfTextWithOcrMock.mockResolvedValue(
      "The tenant may terminate by giving 60 days written notice before the renewal date.",
    );

    const response = await POST(
      jsonRequest({ question: "What is the termination clause?" }),
      routeContext(document.id),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.answer).toContain("Based on the indexed document excerpts");
    expect(db().document_chunks).toEqual([
      expect.objectContaining({
        document_id: document.id,
        user_id: userA.id,
        content: "The tenant may terminate by giving 60 days written notice before the renewal date.",
      }),
    ]);
    expect(body.citations.length).toBeGreaterThan(0);
  });

  it("rebuilds the index from a pasted-text document without using the PDF extractor", async () => {
    const document = seedDocument(userA, {
      status: "ready",
      file_name: "pasted-contract.txt",
      mime_type: "text/plain",
    });
    const storedText = "The tenant may terminate by giving 60 days written notice.";
    storageCalls().files.set(document.storage_path, {
      text: async () => storedText,
      type: "text/plain",
      size: storedText.length,
    } as Blob);

    const response = await POST(
      jsonRequest({ question: "What is the termination clause?" }),
      routeContext(document.id),
    );

    expect(response.status).toBe(200);
    expect(extractPdfTextWithOcrMock).not.toHaveBeenCalled();
    expect(db().document_chunks).toEqual([
      expect.objectContaining({
        document_id: document.id,
        content: "The tenant may terminate by giving 60 days written notice.",
      }),
    ]);
  });

  it("returns JSON 429 before opening a stream when the daily Q&A limit is reached", async () => {
    for (let index = 0; index < 25; index += 1) {
      seedUsageMetric(userA, {
        id: `usage-${index}`,
        job_type: "qa_question",
        created_at: new Date().toISOString(),
      });
    }

    const response = await POST(
      jsonRequest(
        { question: "What is the termination clause?" },
        { headers: { Accept: "text/event-stream" } },
      ),
      routeContext("any-document"),
    );
    const body = await response.json();

    expect(response.status).toBe(429);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(body).toMatchObject({
      error: "You've reached your 25-question daily limit on the free plan.",
      code: "QA_RATE_LIMIT",
      limit: 25,
      used: 25,
      plan: "free",
    });
    expect(body.resetsAt).toBeTruthy();
  });

  it("answers from indexed chunks with citations and logs usage", async () => {
    const document = seedDocument(userA, { status: "ready" });
    const chunk = seedDocumentChunk(document.id, userA, {
      id: "chunk-1",
      content: "The tenant may terminate by giving 60 days written notice before the renewal date.",
      page_number: 4,
    });

    const response = await POST(
      jsonRequest({ question: "What is the termination clause?" }),
      routeContext(document.id),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.answer).toContain("Based on the indexed document excerpts");
    expect(body.citations).toEqual([
      {
        chunkId: chunk.id,
        pageNumber: 4,
        snippet: chunk.content.slice(0, 200),
      },
    ]);
    expect(db().usage_metrics).toHaveLength(1);
    expect(db().usage_metrics[0]).toMatchObject({
      user_id: userA.id,
      document_id: document.id,
      job_type: "qa_question",
      provider: "mock",
      status: "completed",
    });
    expect(body.conversation).toMatchObject({
      title: "What is the termination clause?",
      documentId: document.id,
      isNew: true,
    });
    expect(db().qa_messages).toEqual([
      expect.objectContaining({ conversation_id: body.conversation.id, role: "user" }),
      expect.objectContaining({ conversation_id: body.conversation.id, role: "assistant" }),
    ]);
  });

  it("continues an existing document conversation and appends the new turn", async () => {
    const document = seedDocument(userA, { status: "ready" });
    seedDocumentChunk(document.id, userA, {
      id: "chunk-1",
      content: "The tenant may terminate by giving 60 days written notice before renewal.",
    });
    const conversation = seedConversation(userA, {
      id: "33333333-3333-4333-8333-333333333333",
      document_id: document.id,
      title: "Termination clause",
    });
    seedMessage(conversation.id, {
      id: "message-1",
      role: "user",
      content: "What is the termination clause?",
      created_at: "2026-06-01T10:00:00.000Z",
    });
    seedMessage(conversation.id, {
      id: "message-2",
      role: "assistant",
      content: "It allows termination with written notice.",
      created_at: "2026-06-01T10:01:00.000Z",
    });

    const response = await POST(
      jsonRequest({
        question: "And what is the notice period?",
        conversationId: conversation.id,
      }),
      routeContext(document.id),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.conversation).toMatchObject({
      id: conversation.id,
      isNew: false,
    });
    expect(db().qa_messages.map((message) => message.role)).toEqual([
      "user",
      "assistant",
      "user",
      "assistant",
    ]);
    expect(db().qa_messages[2]).toMatchObject({
      conversation_id: conversation.id,
      content: "And what is the notice period?",
    });
  });

  it("streams citations, token frames, and done when requested", async () => {
    const document = seedDocument(userA, { status: "ready" });
    seedDocumentChunk(document.id, userA, {
      id: "chunk-1",
      content: "The tenant may terminate by giving 60 days written notice before the renewal date.",
      page_number: 4,
    });

    const response = await POST(
      jsonRequest(
        { question: "What is the termination clause?" },
        { headers: { Accept: "text/event-stream" } },
      ),
      routeContext(document.id),
    );
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    expect(body).toContain("event: citations");
    expect(body).toContain("event: conversation");
    expect(body).toContain('"chunkId":"chunk-1"');
    expect(body).toContain("event: token");
    expect(body).toContain("event: done");
    expect(db().usage_metrics).toHaveLength(1);
    expect(db().usage_metrics[0]).toMatchObject({
      user_id: userA.id,
      document_id: document.id,
      job_type: "qa_question",
      status: "completed",
    });
  });

  it("keeps tenant isolation for cross-tenant ask attempts", async () => {
    const documentA = seedDocument(userA, { status: "ready" });
    seedDocumentChunk(documentA.id, userA, { id: "chunk-a" });

    setSupabaseUser(userB);
    const response = await POST(
      jsonRequest({ question: "What does the notice clause say?" }),
      routeContext(documentA.id),
    );

    expect(response.status).toBe(404);
    expect(db().usage_metrics).toHaveLength(0);
  });
});
