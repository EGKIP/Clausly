import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import * as DocumentPicker from "expo-document-picker";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthProvider";
import { readApiUrl } from "../config";
import { UploadError, uploadContract, type PickedFile } from "./uploadContract";

export type UploadState =
  | { kind: "idle" }
  | { kind: "uploading"; name: string; progress: number }
  | { kind: "done"; name: string }
  | { kind: "error"; message: string };

export const UNAVAILABLE_MESSAGE = "Upload isn't available in this build.";

// What the server accepts (src/app/api/upload/route.ts): PDF, DOCX, TXT, PNG, JPG.
export const PICKER_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "image/png",
  "image/jpeg",
];

// Injected in tests; production uses the built-in picker and the configured API origin.
export type Uploader = {
  pick: () => Promise<PickedFile | null>;
  upload: (file: PickedFile, onProgress: (fraction: number) => void, signal: AbortSignal) => Promise<{ id: string }>;
};

// Tests provide a fake through App's `uploader` prop.
export const UploaderContext = createContext<Uploader | undefined>(undefined);

async function pickWithSystemPicker(): Promise<PickedFile | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: PICKER_TYPES, copyToCacheDirectory: true });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  return { uri: asset.uri, name: asset.name, mimeType: asset.mimeType, size: asset.size };
}

export function useUpload() {
  const injected = useContext(UploaderContext);
  const { getAccessToken, session } = useAuth();
  const queryClient = useQueryClient();
  const userId = session?.user.id ?? "";
  const [state, setState] = useState<UploadState>({ kind: "idle" });
  const abortRef = useRef<AbortController | null>(null);
  const busy = useRef(false);
  const mounted = useRef(true);

  // Leaving the screen (or signing out, which unmounts it) abandons the request.
  // `mounted` also covers a picker that finishes after unmount: no controller
  // exists yet then, so without it the upload would still start.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const start = useCallback(async () => {
    if (busy.current) return;
    const apiUrl = readApiUrl();
    const uploader: Uploader | null =
      injected ??
      (apiUrl
        ? {
            pick: pickWithSystemPicker,
            upload: (file, onProgress, signal) =>
              uploadContract({ baseUrl: apiUrl, getAccessToken, file, onProgress, signal }),
          }
        : null);
    if (!uploader) {
      setState({ kind: "error", message: UNAVAILABLE_MESSAGE });
      return;
    }
    busy.current = true;
    try {
      const file = await uploader.pick();
      if (!file || !mounted.current) return; // cancelled, or the screen is gone
      const controller = new AbortController();
      abortRef.current = controller;
      setState({ kind: "uploading", name: file.name, progress: 0 });
      await uploader.upload(file, (progress) => setState({ kind: "uploading", name: file.name, progress }), controller.signal);
      if (!mounted.current) return;
      setState({ kind: "done", name: file.name });
      // The new row appears (as "Analyzing") once the list refetches.
      await queryClient.invalidateQueries({ queryKey: ["documents", userId] });
    } catch (error) {
      if (!mounted.current || (error instanceof UploadError && error.kind === "cancelled")) return;
      setState({
        kind: "error",
        message: error instanceof UploadError ? error.message : "Couldn't upload this contract. Please try again.",
      });
      // The server may still have saved the file; show it if so.
      if (error instanceof UploadError && (error.kind === "timeout" || error.kind === "network")) {
        await queryClient.invalidateQueries({ queryKey: ["documents", userId] });
      }
    } finally {
      busy.current = false;
      abortRef.current = null;
    }
  }, [injected, getAccessToken, queryClient, userId]);

  return { state, start, dismiss: () => setState({ kind: "idle" }) };
}
