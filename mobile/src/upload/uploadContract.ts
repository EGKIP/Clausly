// Multipart upload to POST /api/upload (src/app/api/upload/route.ts).
//
// The shared API client JSON-encodes bodies, so it cannot send a file. This is a
// scoped multipart transport: XMLHttpRequest (for upload progress), no
// Content-Type header (the runtime sets the multipart boundary), bearer token and
// X-Clausly-Client like every other call (ADR-0003).
import app from "../../app.json";

export const MAX_UPLOAD_MB = 4; // checked against src/lib/upload/limits.ts in upload.test.tsx
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

// Bounded so a stalled connection fails with a clear message instead of hanging forever.
export const UPLOAD_TIMEOUT_MS = 120_000;

export const CLIENT_HEADER_VALUE = `ios/${app.expo.version}`;

export type PickedFile = { uri: string; name: string; mimeType?: string | null; size?: number | null };

export type UploadOptions = {
  baseUrl: string;
  getAccessToken: () => Promise<string | null>;
  file: PickedFile;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
  /** Injected in tests. */
  createRequest?: () => XMLHttpRequest;
};

export class UploadError extends Error {
  constructor(
    /** Safe to show to the user. */
    message: string,
    readonly kind: "validation" | "auth" | "plan" | "too_large" | "network" | "timeout" | "server" | "cancelled",
  ) {
    super(message);
    this.name = "UploadError";
  }
}

export const TOO_LARGE_MESSAGE = `That file is too large. Contracts must be ${MAX_UPLOAD_MB} MB or smaller.`;
const NETWORK_MESSAGE = "Couldn't upload. Check your connection and try again.";
// The server may have accepted the file before the timeout, so don't suggest an
// immediate retry: a duplicate would count toward the free plan limit.
export const TIMEOUT_MESSAGE =
  "The upload took too long to confirm. Check your documents list before trying again.";
// Same risk when the connection drops after the whole file was sent.
export const UNCONFIRMED_MESSAGE =
  "The connection dropped before the upload was confirmed. Check your documents list before trying again.";
const SERVER_MESSAGE = "Couldn't upload this contract right now. Please try again.";
const AUTH_MESSAGE = "Your session has expired. Sign in again to upload.";

// Map a response to a message we are willing to show. Server `error` text is used
// only for 400 validation issues and the 402 plan limit, never for 5xx.
export function describeFailure(status: number, body: unknown): UploadError {
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const error = typeof record.error === "string" ? record.error : null;
  if (status === 401) return new UploadError(AUTH_MESSAGE, "auth");
  if (status === 402) return new UploadError(error ?? "You've reached your plan's document limit.", "plan");
  if (status === 413) return new UploadError(TOO_LARGE_MESSAGE, "too_large");
  if (status === 400) {
    const issues = Array.isArray(record.issues) ? record.issues : [];
    const first = issues.find(
      (i): i is { message: string } => !!i && typeof (i as { message?: unknown }).message === "string",
    );
    return new UploadError(first?.message ?? error ?? "This file can't be uploaded.", "validation");
  }
  return new UploadError(SERVER_MESSAGE, "server");
}

export function uploadContract(options: UploadOptions): Promise<{ id: string }> {
  const { file, baseUrl, signal } = options;
  if (typeof file.size === "number" && file.size > MAX_UPLOAD_BYTES) {
    return Promise.reject(new UploadError(TOO_LARGE_MESSAGE, "too_large"));
  }
  return (async () => {
    const token = await options.getAccessToken();
    if (!token) throw new UploadError(AUTH_MESSAGE, "auth");
    if (signal?.aborted) throw new UploadError("Upload cancelled.", "cancelled");

    return new Promise<{ id: string }>((resolve, reject) => {
      const xhr = options.createRequest ? options.createRequest() : new XMLHttpRequest();
      xhr.open("POST", `${baseUrl.replace(/\/+$/, "")}/api/upload`);
      xhr.setRequestHeader("Authorization", `Bearer ${token}`);
      xhr.setRequestHeader("X-Clausly-Client", CLIENT_HEADER_VALUE);
      xhr.setRequestHeader("Accept", "application/json");
      xhr.timeout = UPLOAD_TIMEOUT_MS;
      let fullySent = false;
      if (xhr.upload) {
        xhr.upload.onprogress = (event) => {
          fullySent = event.lengthComputable && event.total > 0 && event.loaded >= event.total;
          if (event.lengthComputable && event.total > 0) options.onProgress?.(event.loaded / event.total);
        };
      }
      xhr.onload = () => {
        let body: unknown = null;
        try {
          body = JSON.parse(xhr.responseText);
        } catch {
          body = null;
        }
        if (xhr.status >= 200 && xhr.status < 300) {
          const id = body && typeof (body as { id?: unknown }).id === "string" ? (body as { id: string }).id : null;
          if (id) return resolve({ id });
          return reject(new UploadError(SERVER_MESSAGE, "server"));
        }
        reject(describeFailure(xhr.status, body));
      };
      xhr.onerror = () => reject(new UploadError(fullySent ? UNCONFIRMED_MESSAGE : NETWORK_MESSAGE, "network"));
      xhr.ontimeout = () => reject(new UploadError(TIMEOUT_MESSAGE, "timeout"));
      xhr.onabort = () => reject(new UploadError("Upload cancelled.", "cancelled"));
      signal?.addEventListener("abort", () => xhr.abort());

      // React Native's FormData accepts a { uri, name, type } file descriptor.
      const form = new FormData();
      form.append("file", {
        uri: file.uri,
        name: file.name,
        type: file.mimeType ?? "application/octet-stream",
      } as unknown as Blob);
      xhr.send(form);
    });
  })();
}
