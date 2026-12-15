# @clausly/shared

Contracts shared by the web app (repo root) and the planned Expo app (`mobile/`):
zod schemas, DB types, the typed API client, and pure helpers. No UI and no
platform APIs (no DOM, no Node built-ins), so it runs in Next.js and React Native.

- `npm test -w @clausly/shared` typechecks with this package's stricter config, then runs its tests.
- The root `npm test` runs it too, so CI covers it.
- It ships TypeScript source; consumers compile it (Next via `transpilePackages`, added when the web app first imports it in S04).
