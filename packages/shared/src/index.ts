// Public entry point of @clausly/shared. Schemas, DB types and the API client
// move here in S04/S05 (docs/mobile/PROGRESS.md); until then the web app does
// not import this package, so its build output is unchanged.

/** Request header a non-web client uses to identify itself, e.g. `ios/1.0.0`. */
export const CLIENT_HEADER = "X-Clausly-Client";

export type ClientPlatform = "web" | "ios" | "android";

/** Formats the `X-Clausly-Client` header value: `<platform>/<version>`. */
export function clientHeaderValue(platform: ClientPlatform, version: string): string {
  const trimmed = version.trim();
  if (!trimmed) throw new Error("Client version is required.");
  return `${platform}/${trimmed}`;
}
