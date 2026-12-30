import { useMemo } from "react";
import { createApiClient, type ApiClient } from "@clausly/shared";
import app from "../../app.json";
import { useAuth } from "../auth/AuthProvider";
import { readApiUrl } from "../config";

/** The typed Clausly API for the signed-in user, or null when this build has no API origin. */
export function useApiClient(): ApiClient | null {
  const { getAccessToken } = useAuth();
  return useMemo(() => {
    const baseUrl = readApiUrl();
    if (!baseUrl) return null;
    return createApiClient({ baseUrl, client: { platform: "ios", version: app.expo.version }, getAccessToken });
  }, [getAccessToken]);
}
