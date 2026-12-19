// Oldest native app version the API still serves. Raise it (MAJOR.MINOR.PATCH)
// when a release must force older builds to upgrade; the app reads it from
// GET /api/client-config. No native build has shipped yet, so nothing is blocked.
export const MIN_SUPPORTED_CLIENT_VERSION = "0.0.0";
