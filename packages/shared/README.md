# @clausly/shared

The one contract shared by the web app (repo root) and the planned Expo app
(`mobile/`): zod schemas, database types, the typed API client, and pure
helpers. No UI code, no DOM or Node APIs, no secrets.

- Source-only TypeScript (no build step); consumers compile it.
- Tests: `npm test -w @clausly/shared` (the root `npm test` also runs them, so CI covers them).
- Typecheck: `npm run typecheck -w @clausly/shared` (the root `npx tsc --noEmit` also covers it).

See `docs/mobile/PLAN.md` §2 and `docs/mobile/PROGRESS.md` (S03–S05).
