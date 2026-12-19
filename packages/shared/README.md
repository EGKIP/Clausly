# @clausly/shared

The one contract shared by the web app (repo root) and the planned Expo app
(`mobile/`): zod schemas, database types, the typed API client, and pure
helpers. No UI code, no DOM or Node APIs, no secrets.

- Source-only TypeScript (no build step); consumers compile it.
- Tests: `npm test -w @clausly/shared` (node environment, no DOM).
- Typecheck: `npm run typecheck -w @clausly/shared` (no DOM or Node types).
- The root `npm test` runs both after the web tests, so CI's existing Test step
  fails if shared code uses a DOM- or Node-only API.

## What lives here
- `src/schemas.ts`: zod request schemas (reminders, notification preferences,
  dates). The web re-exports them from `src/lib/validation`.
- `src/reminders.ts`: the reminder schemas the API routes validate with (list
  query, PATCH edits, approval overrides; snake_case fields). The web
  re-exports them from `src/lib/reminders/validation.ts`.
- `src/database.ts`: the Supabase `Database` types. The web re-exports them from
  `src/lib/supabase/types.ts`. When a migration changes the schema, update this
  file (not the re-export).

See `docs/mobile/PLAN.md` §2 and `docs/mobile/PROGRESS.md` (S03–S05).
