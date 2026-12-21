import { NextResponse } from "next/server";
import { CLIENT_HEADER, isVersionSupported, parseClientHeader, type ClientConfig } from "@clausly/shared";
import { MIN_SUPPORTED_CLIENT_VERSION } from "@/lib/client/version-policy";

// Public and unauthenticated: native apps call it before sign-in to learn
// whether they must upgrade. It returns no user data.
export async function GET(request: Request) {
  const client = parseClientHeader(request.headers.get(CLIENT_HEADER));
  const body: ClientConfig = {
    minSupportedVersion: MIN_SUPPORTED_CLIENT_VERSION,
    client,
    upgradeRequired: client ? !isVersionSupported(client.version, MIN_SUPPORTED_CLIENT_VERSION) : false,
  };
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
