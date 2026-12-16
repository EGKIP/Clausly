// Public entry point of @clausly/shared. Schemas, DB types and the API client
// move here in later steps (docs/mobile/PROGRESS.md S04, S05). Until then the
// web app does not import this package, so its build output is unchanged.

/** Bumped when a breaking change to the shared contract lands. */
export const SHARED_CONTRACT_VERSION = 1 as const;
