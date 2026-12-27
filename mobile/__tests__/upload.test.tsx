import { readFileSync } from "node:fs";
import { join } from "node:path";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import App from "../App";
import { readApiUrl } from "../src/config";
import { UPLOAD_DONE_MESSAGE } from "../src/screens/DocumentsScreen";
import { UNAVAILABLE_MESSAGE, type Uploader } from "../src/upload/useUpload";
import {
  CLIENT_HEADER_VALUE,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_MB,
  TIMEOUT_MESSAGE,
  TOO_LARGE_MESSAGE,
  UNCONFIRMED_MESSAGE,
  UPLOAD_TIMEOUT_MS,
  UploadError,
  describeFailure,
  uploadContract,
} from "../src/upload/uploadContract";
import { createFakeAuth, makeSession } from "../test-utils/fakeAuth";
import { makeDoc, sourceReturning, testQueryClient } from "../test-utils/documents";

jest.mock("react-native-safe-area-context", () => {
  const mock = jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock");
  return mock.default;
});
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));

beforeEach(async () => {
  await AsyncStorage.clear();
});

const FILE = { uri: "file:///tmp/lease.pdf", name: "lease.pdf", mimeType: "application/pdf", size: 1000 };

async function renderWith(uploader?: Uploader, source = sourceReturning([makeDoc()])) {
  const fake = createFakeAuth(makeSession());
  await render(
    <App client={fake.client} documentsSource={source} queryClient={testQueryClient()} uploader={uploader} />,
  );
  await screen.findByText("Apartment lease");
  return { source };
}

describe("upload flow", () => {
  it("does not start an upload if the picker finishes after the screen is gone", async () => {
    let resolvePick!: (f: typeof FILE | null) => void;
    const uploader: Uploader = {
      pick: jest.fn(() => new Promise<typeof FILE | null>((resolve) => (resolvePick = resolve))),
      upload: jest.fn(),
    };
    const fake = createFakeAuth(makeSession());
    const view = await render(
      <App client={fake.client} documentsSource={sourceReturning([makeDoc()])} queryClient={testQueryClient()} uploader={uploader} />,
    );
    await screen.findByText("Apartment lease");
    await fireEvent.press(screen.getByLabelText("Upload a contract"));
    await view.unmount(); // e.g. signed out while the system picker was open
    await act(async () => resolvePick(FILE));
    expect(uploader.upload).not.toHaveBeenCalled();
  });

  it("picks a file, shows progress, then confirms and refreshes the list", async () => {
    let progress!: (f: number) => void;
    let finish!: () => void;
    const uploader: Uploader = {
      pick: jest.fn(async () => FILE),
      upload: jest.fn(
        (_file, onProgress) =>
          new Promise<{ id: string }>((resolve) => {
            progress = onProgress;
            finish = () => resolve({ id: "new" });
          }),
      ),
    };
    const { source } = await renderWith(uploader);
    const before = source.list.mock.calls.length;

    await fireEvent.press(screen.getByLabelText("Upload a contract"));
    expect(await screen.findByText("Uploading lease.pdf")).toBeTruthy();
    await act(async () => progress(0.5));
    expect(screen.getByText("50%")).toBeTruthy();

    await act(async () => finish());
    expect(await screen.findByText(UPLOAD_DONE_MESSAGE)).toBeTruthy();
    expect(source.list.mock.calls.length).toBeGreaterThan(before); // list refetched
  });

  it("does nothing when the picker is cancelled", async () => {
    const uploader: Uploader = { pick: jest.fn(async () => null), upload: jest.fn() };
    await renderWith(uploader);
    await fireEvent.press(screen.getByLabelText("Upload a contract"));
    expect(uploader.upload).not.toHaveBeenCalled();
    expect(screen.queryByText(UPLOAD_DONE_MESSAGE)).toBeNull();
  });

  it("shows a safe error message and allows dismissing it", async () => {
    const uploader: Uploader = {
      pick: async () => FILE,
      upload: async () => {
        throw new UploadError("Free plan is limited to 5 documents.", "plan");
      },
    };
    await renderWith(uploader);
    await fireEvent.press(screen.getByLabelText("Upload a contract"));
    expect(await screen.findByText("Free plan is limited to 5 documents.")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Dismiss"));
    expect(screen.queryByText("Free plan is limited to 5 documents.")).toBeNull();
  });

  it.each([
    ["a timeout", "timeout", TIMEOUT_MESSAGE],
    ["a dropped connection", "network", UNCONFIRMED_MESSAGE],
  ] as const)("refreshes the list after %s, in case the file was saved", async (_label, kind, message) => {
    const uploader: Uploader = {
      pick: async () => FILE,
      upload: async () => {
        throw new UploadError(message, kind);
      },
    };
    const { source } = await renderWith(uploader);
    const before = source.list.mock.calls.length;
    await fireEvent.press(screen.getByLabelText("Upload a contract"));
    expect(await screen.findByText(message)).toBeTruthy();
    expect(source.list.mock.calls.length).toBeGreaterThan(before);
  });

  it("says upload is unavailable when the build has no API origin", async () => {
    await renderWith(undefined);
    await fireEvent.press(screen.getByLabelText("Upload a contract"));
    expect(await screen.findByText(UNAVAILABLE_MESSAGE)).toBeTruthy();
  });
});

describe("uploadContract transport", () => {
  function fakeXhr(status: number, responseText: string) {
    const xhr = {
      headers: {} as Record<string, string>,
      upload: {} as { onprogress?: (e: unknown) => void },
      open: jest.fn(),
      setRequestHeader(name: string, value: string) {
        this.headers[name] = value;
      },
      send: jest.fn(function (this: Record<string, unknown>) {
        const self = this as unknown as { upload: { onprogress?: (e: unknown) => void }; status: number; responseText: string; onload: () => void };
        self.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 4 });
        self.status = status;
        self.responseText = responseText;
        self.onload();
      }),
      status: 0,
      responseText: "",
      onload: () => {},
      onerror: () => {},
      onabort: () => {},
      ontimeout: () => {},
    };
    return xhr;
  }
  const base = { baseUrl: "https://app.example.test/", getAccessToken: async () => "tok", file: FILE };

  it("posts to /api/upload with bearer token and client header, reporting progress", async () => {
    const xhr = fakeXhr(201, JSON.stringify({ id: "doc-9" }));
    const onProgress = jest.fn();
    const result = await uploadContract({ ...base, onProgress, createRequest: () => xhr as never });
    expect(result).toEqual({ id: "doc-9" });
    expect(xhr.open).toHaveBeenCalledWith("POST", "https://app.example.test/api/upload");
    expect(xhr.headers.Authorization).toBe("Bearer tok");
    expect(xhr.headers["X-Clausly-Client"]).toBe(CLIENT_HEADER_VALUE);
    expect(xhr.headers["Content-Type"]).toBeUndefined(); // runtime sets the multipart boundary
    expect(onProgress).toHaveBeenCalledWith(0.25);
  });

  it("rejects an over-limit file before any network call", async () => {
    const createRequest = jest.fn();
    await expect(
      uploadContract({ ...base, file: { ...FILE, size: MAX_UPLOAD_BYTES + 1 }, createRequest: createRequest as never }),
    ).rejects.toMatchObject({ message: TOO_LARGE_MESSAGE, kind: "too_large" });
    expect(createRequest).not.toHaveBeenCalled();
  });

  it("fails as an auth error when signed out, without a request", async () => {
    const createRequest = jest.fn();
    await expect(
      uploadContract({ ...base, getAccessToken: async () => null, createRequest: createRequest as never }),
    ).rejects.toMatchObject({ kind: "auth" });
    expect(createRequest).not.toHaveBeenCalled();
  });

  it("maps server responses to safe messages", () => {
    expect(describeFailure(400, { issues: [{ path: "file", message: "Contract file must be 4 MB or smaller." }] }).message).toBe(
      "Contract file must be 4 MB or smaller.",
    );
    expect(describeFailure(402, { error: "Free plan is limited to 5 documents.", code: "PLAN_LIMIT_DOCUMENTS" })).toMatchObject({
      kind: "plan",
      message: "Free plan is limited to 5 documents.",
    });
    expect(describeFailure(413, {}).kind).toBe("too_large");
    expect(describeFailure(401, {}).kind).toBe("auth");
    const server = describeFailure(500, { error: "duplicate key value violates constraint" });
    expect(server.kind).toBe("server");
    expect(server.message).not.toMatch(/constraint/); // never echo 5xx internals
  });

  it("sets a bounded timeout and reports a timeout without inviting a duplicate", async () => {
    const xhr = fakeXhr(0, "") as ReturnType<typeof fakeXhr> & { timeout?: number };
    xhr.send = jest.fn(function () {
      xhr.ontimeout();
    });
    await expect(uploadContract({ ...base, createRequest: () => xhr as never })).rejects.toMatchObject({
      kind: "timeout",
      message: TIMEOUT_MESSAGE,
    });
    expect(xhr.timeout).toBe(UPLOAD_TIMEOUT_MS);
  });

  it("surfaces a network failure", async () => {
    const xhr = fakeXhr(0, "");
    xhr.send = jest.fn(function () {
      xhr.onerror();
    });
    await expect(uploadContract({ ...base, createRequest: () => xhr as never })).rejects.toMatchObject({
      kind: "network",
      message: "Couldn't upload. Check your connection and try again.",
    });
  });

  it("does not invite a retry when the connection drops after the whole file was sent", async () => {
    const xhr = fakeXhr(0, "");
    xhr.send = jest.fn(function () {
      xhr.upload.onprogress?.({ lengthComputable: true, loaded: 4, total: 4 });
      xhr.onerror();
    });
    await expect(uploadContract({ ...base, createRequest: () => xhr as never })).rejects.toMatchObject({
      kind: "network",
      message: UNCONFIRMED_MESSAGE,
    });
  });
});

describe("upload configuration", () => {
  it("uses the same size cap as the web app", () => {
    const web = readFileSync(join(__dirname, "../../src/lib/upload/limits.ts"), "utf8");
    expect(web).toContain(`export const MAX_UPLOAD_MB = ${MAX_UPLOAD_MB};`);
  });

  it.each([
    ["https://app.example.test/", "https://app.example.test"],
    ["http://127.0.0.1:8140", "http://127.0.0.1:8140"],
    ["http://localhost:3000", "http://localhost:3000"],
    ["http://app.example.test", null],
    ["http://localhost.example.test", null],
    ["https://app.example.test/path", null],
    ["https://user@app.example.test", null],
    ["app.example.test", null],
    ["", null],
  ])("only sends the token to a safe origin: %s", (raw, expected) => {
    expect(readApiUrl(raw)).toBe(expected);
  });
});
