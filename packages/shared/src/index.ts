// Public entry point of @clausly/shared: the contract the web app and the
// planned mobile app both build on. The typed API client lands in S05
// (docs/mobile/PROGRESS.md).

/** Bumped when a breaking change to the shared contract lands. */
export const SHARED_CONTRACT_VERSION = 1 as const;

export * from "./schemas";
export * from "./reminders";
export type { Database, Json } from "./database";
export * from "./client";
export * from "./api-client";
export * from "./profile";
