# Quality Log

Daily autonomous quality/maintenance runs for Clausly. Newest entries at the bottom. Entries are not rewritten after the fact.

## 2026-09-03

### Quality Gates
- Build: pass
- Typecheck: pass (`tsc --noEmit`)
- Lint: pass (`next lint`, no warnings)
- Unit tests: pass (524/524, 97 files, vitest)
- E2E: none configured (no Playwright in this repo yet)

### Issues Found
- **P3 (hardening):** Supabase security advisor flagged mutable `search_path` on `public.set_updated_at`, `public.match_document_chunks`, `public.match_portfolio_chunks`. Not exploitable today (no unqualified/shadowable references in their bodies), but pinning `search_path` is standard defense-in-depth.
- **P3 (hardening):** `public.handle_new_user()` (the `on_auth_user_created` trigger function) was directly executable via PostgREST RPC by `anon`/`authenticated`. Calling it outside trigger context errors out (`NEW` is unset), so not exploitable, but the grant was unnecessary surface.
- **P4 (info, no code fix):** `auth_leaked_password_protection` is disabled in Supabase Auth settings. This is a dashboard/account setting, not a migration — recommend the owner enable it in Supabase Auth → Policies.
- **P4 (info, no code fix):** `vector` extension is installed in the `public` schema rather than a dedicated schema. Low risk; moving it is a nontrivial migration (every `vector` column/type reference would need re-qualifying) and not worth the churn right now.
- Reviewed `sendWelcomeEmailOnceForUser` (`src/lib/notifications/welcome.ts`): read-then-write idempotency check has a narrow race if the auth callback fires twice concurrently (e.g. duplicate navigation to `/auth/callback`), which could send two welcome emails. Sequential idempotency is tested; concurrent idempotency is not. Judged P4/cosmetic (duplicate transactional email, no data or security impact) — not fixed today to avoid changing failure-handling semantics without a stronger justification. Documented for a future pass if it recurs in practice.

### Fixes Completed
- Added `supabase/migrations/20260903000100_harden_function_search_path.sql`: pins `search_path = public` on `set_updated_at`, `match_document_chunks`, `match_portfolio_chunks`, and revokes the unused public/anon/authenticated execute grants on `handle_new_user`. Pure `ALTER FUNCTION`/`REVOKE` statements — no behavior change, not yet applied to the live database (ships through the normal migration/deploy path).

### Tests Added/Changed
- None. The migration has no application-code surface to unit test; correctness was verified by re-reading the live function bodies via Supabase's read-only advisor/schema tools against `clausly-prod` (no writes made to the database in this session).

### Remaining Concerns
- No P0/P1 issues found. Auth, document upload/analysis, reminders, and tenant-isolation flows all have passing regression coverage (see `tests/integration/rls-isolation.test.ts` for cross-user isolation).
- No E2E/browser test harness exists yet (no Playwright config, no live Supabase credentials in this environment) — UI flows were verified by reading route/component code and existing component tests, not by driving a live browser. Adding Playwright is a reasonable future investment given the app is otherwise stable.
- Owner action recommended (not code): enable leaked-password protection in Supabase Auth settings for `clausly-prod`.

### PR/Branch
- Branch: `claude/upbeat-newton-5i3moz`
- PR: opened against `main` (see PR description for link)

## 2026-09-08

### Quality Gates
- Build: pass
- Typecheck: pass (`tsc --noEmit`)
- Lint: pass (`next lint`, no warnings)
- Unit tests: pass (538/538, 98 files, vitest — 7 new)
- E2E: none configured (still no Playwright in this repo)

### Issues Found
- **P1:** Approving a reminder already blocks a past `fire_on` date (`/api/reminders/[id]/approve`), but editing an *already-approved* reminder via `PATCH /api/reminders/[id]` had no equivalent guard — a user could silently drag an approved reminder's date into the past and it would sit there forever with no email ever firing and no error shown. Compounding it, the "date has already passed" warning in `DocumentRemindersSection` only rendered on rows with an `onApprove` handler, which approved rows never have, so there was no visual signal either.
- **P2:** `DeleteDocumentButton` never called `notifyDocumentsChanged()` after a successful delete (unlike the upload flow, which does). Any other mounted consumer of `useDocuments()` — the command palette, the reminders page — kept showing the deleted document until it happened to remount, so a user could delete a doc, open ⌘K, click the still-listed result, and land on a 404.
- **P2:** `DELETE /api/documents/[id]` removed the Storage object before deleting the DB row. If the DB delete then failed, the file was already gone but the document row (and its UI entry) remained, with no way to preview/reopen it and no cleanup path.
- **P3 (deploy hygiene, not app code):** Confirmed via Supabase advisors that the security-hardening migrations written in the two most recent daily runs (search_path pin, `handle_new_user`/`delete_account` grant tightening) were still flagged as unresolved in production — `list_migrations` on `clausly-prod` showed only one migration (`document_analysis_recovery`) ever actually applied. The repo also had two migration files sharing the identical version prefix `20260903000100`, which would collide in Supabase's migration-history table on a real `supabase db push`.
- **P4:** `DELETE /api/reminders/[id]` (dismiss) had no guard against dismissing an already-`sent` reminder, unlike `PATCH` and `approve`, which both reject it with 409. Not reachable from the current UI, but an API-level inconsistency.
- Reviewed the stuck-analysis polling path (`use-document.ts` + `analysis-gate.tsx`): recovery is handled by the `/api/admin/recover-stuck-analyses` cron (every 10 min, 10-min stuck threshold), so a genuinely stuck job can leave a user watching a plain "Reading your contract…" skeleton for up to ~30 minutes with no in-UI "this is taking a while" messaging. Judged P3 and not fixed today — the existing cron already bounds the damage, and a client-side timeout banner is a reasonable future improvement without urgency.

### Fixes Completed
- `src/app/api/reminders/[id]/route.ts`: PATCH now rejects updates to an approved reminder whose effective `fire_on` (after any date override in the same request) is in the past, mirroring the approve endpoint. DELETE now rejects dismissing a `sent` reminder (409), matching PATCH/approve.
- `src/components/dashboard/reminders/reminder-edit-modal.tsx`: client-side check blocks saving an approved reminder into a past date before the request is even sent.
- `src/components/dashboard/reminders/document-reminders-section.tsx`: the "date has already passed" warning now renders for approved rows too, not just suggested ones awaiting approval.
- `src/components/dashboard/document-actions/delete-document-button.tsx`: calls `notifyDocumentsChanged()` after a successful delete so every mounted document list (command palette, reminders page, etc.) drops the deleted document immediately.
- `src/app/api/documents/[id]/route.ts`: delete order swapped so the DB row is removed first (the durable, user-visible step) and Storage cleanup happens after, best-effort — a storage-removal failure no longer leaves an orphaned, broken document visible in the UI.
- Applied the previously-unshipped `harden_function_grants` migration directly to `clausly-prod` via Supabase MCP (pure `GRANT`/`REVOKE`/`ALTER FUNCTION … SET search_path`, no data touched): `anon` can no longer call `delete_account`/`handle_new_user` via RPC, and `search_path` is pinned on `set_updated_at`/`match_document_chunks`/`match_portfolio_chunks`. Verified via Supabase security advisors and a direct `has_function_privilege` query before/after. Removed the redundant, duplicate-timestamped `20260903000100_harden_function_search_path.sql` migration file from the repo (fully superseded by `20260903000100_harden_function_grants.sql`, which was already checked in).

### Tests Added/Changed
- `src/app/api/reminders/[id]/__tests__/route.test.ts`: past-date rejection on PATCH for approved reminders (including "any edit blocked until the date itself moves forward" parity with approve), confirms suggested reminders can still be freely edited to any date, and a new case for DELETE rejecting a `sent` reminder.
- `src/components/dashboard/reminders/reminder-edit-modal.test.tsx`: new case asserting the modal blocks save and shows an error when moving an approved reminder's date into the past; fixed a stale hardcoded `fireOn: "2026-07-01"` fixture (now in the past relative to real time) to a relative future date so it stops rotting.
- `src/components/dashboard/document-actions/__tests__/delete-document-button.test.tsx`: asserts `DOCUMENTS_CHANGED_EVENT` fires after a successful delete.
- `src/app/api/documents/[id]/__tests__/route.test.ts`: new case confirming the document row is still deleted (200) even when Storage cleanup fails.
- `tests/helpers/supabase.ts`: added `failNextStorageRemove()` helper (mirrors the existing `failNext()` for table ops) to simulate a Storage `remove()` failure in tests.

### Remaining Concerns
- No P0 issues found. No new P1s beyond the one fixed above.
- Supabase advisor still flags `delete_account` as callable by `authenticated` — this is intentional (any signed-in user must be able to delete their *own* account) and the function already enforces `auth.uid() = target_user_id` internally; not further reducible without breaking the feature.
- Owner action still recommended (dashboard setting, not code): enable leaked-password protection in Supabase Auth → Policies for `clausly-prod`.
- `vector` extension still installed in the `public` schema (Supabase advisor, low severity) — moving it is a non-trivial migration touching every `vector` column/type reference; still not worth the churn today.
- Stuck-analysis polling has no in-UI "taking longer than usual" messaging (see Issues Found) — worth picking up in a future run.
- No E2E/browser test harness exists yet — flows were verified by reading route/component code, adding/running targeted unit + integration tests, and (for the DB/RLS layer) live read-only queries against `clausly-prod` via Supabase MCP. Playwright remains a reasonable future investment.

### PR/Branch
- Branch: `claude/upbeat-newton-0ayodt`
- PR: opened against `main` (see PR description for link)

## 2026-09-09

### Quality Gates
- Build: pass
- Typecheck: pass (`tsc --noEmit`)
- Lint: pass (`next lint`, no warnings)
- Unit tests: pass (557/557, 101 files, vitest — 19 new)
- E2E: none configured (still no Playwright in this repo)

### Issues Found
- **P1:** The "forgot password" flow was completely non-functional. `resetPasswordForEmail` sent a link redirecting to `/login`; middleware forwarded the recovery `code` to `/auth/callback`, which exchanged it for a live session and redirected straight to `/dashboard`. No page anywhere called `supabase.auth.updateUser`, so a user could request a reset, click the email, land fully signed in, and never be shown a form to actually set a new password — their old password stayed unchanged with no error or explanation.
- **P1:** Open redirect via the `next` query param on `/login` and in `/auth/callback`. Both only checked `next.startsWith("/")` (`/auth/callback` also excluded literal `"//"`), which a backslash-based payload like `next=/\evil.test` bypasses — `new URL("/\\evil.test", origin)` resolves to `https://evil.test/` in both Node and browsers. On `/login`, a successful password sign-in did `window.location.href = next` directly with no sanitization at all, so a crafted `/login?next=%2F%5Cevil.test` link could send a user to an attacker-controlled site immediately after they authenticated with real credentials.
- **P1:** Approving a suggested reminder left a stale duplicate behind. `useReminders({status: "suggested"})`'s optimistic update (and the subsequent server-response merge) flipped the approved item's `status` in place without removing it from the array, so the reminders page — which renders each hook's `reminders` array directly — showed the same reminder simultaneously under "Suggested" (with live Approve/Edit/Ignore buttons) and "Approved", and the tab count badges were wrong until a full remount.
- **P2:** Signup unconditionally redirected to `/dashboard/welcome` after `supabase.auth.signUp`, ignoring whether the response actually included a session. When email confirmation is required, `signUp` succeeds with `session: null`; the user was bounced straight to a route the middleware then rejected (no session found), landing them back on `/login` with zero explanation — unlike the magic-link and reset flows, which correctly show a "check your inbox" state.
- Two independent read-only audits (dashboard/settings/mobile, and the upload/analysis pipeline) found no other P0/P1s: file-type/size validation, ownership scoping (`.eq('user_id', ...)` on every reminder/document query), analysis attempt-fencing, and the stuck-analysis recovery cron all checked out. Noted for a future pass (P2/P3, not fixed today): the delete-account and reminder-edit modals don't close on Escape or backdrop click (only their explicit Close/Cancel buttons work), and `notification-preferences-card.tsx` is a dead, unused component superseded by `notification-preferences.tsx`.
- Supabase security/performance advisors re-checked against `clausly-prod`: no new findings since the last run (`vector` extension in `public` schema, `delete_account` callable by `authenticated` — both previously reviewed and judged intentional/low-risk; leaked-password protection still disabled, dashboard setting, owner action). `npm audit` flags a moderate/high PostCSS advisory that only resolves via a Next.js 16 major bump — not attempted today, logged as a known dependency risk.

### Fixes Completed
- Added `src/lib/auth/safe-next-path.ts`: resolves the candidate `next` value against a sentinel origin via `new URL()` and rejects anything that doesn't resolve back to that same origin (catches `//`, backslash, and absolute-URL bypasses in one check, not just a `startsWith` heuristic). Wired into `/login` (`src/app/(auth)/login/page.tsx`), `/auth/callback` (replacing its narrower local `safeNextPath`), and `auth-card.tsx`'s client-side password-sign-in redirect as defense-in-depth.
- Added `/reset-password` (`src/app/(auth)/reset-password/page.tsx` + `src/components/auth/reset-password-card.tsx`): the forgot-password email now redirects through `/auth/callback?next=/reset-password` (matching the existing magic-link/OAuth pattern) so the recovery code is exchanged for a session before the user lands on a real "choose a new password" form that calls `supabase.auth.updateUser`. Shows a "link expired" state with a link back to `/forgot-password` if the page is reached without a valid session.
- `src/lib/hooks/use-reminders.ts`: `approve()` now drops the mutated item from the hook's own array whenever its new status no longer matches the `status` filter the hook was fetched with, both in the optimistic update and after the server response — the stale-duplicate row disappears from "Suggested" the moment it's approved instead of waiting for a remount.
- `src/components/auth/auth-card.tsx`: signup now checks `data.session` from `supabase.auth.signUp` and shows the existing "Check your inbox" state when confirmation is required, instead of redirecting into a route the middleware immediately rejects.

### Tests Added/Changed
- `src/lib/auth/__tests__/safe-next-path.test.ts`: new, covers same-origin passthrough plus every bypass shape identified above (`//`, backslash, absolute URL, non-http scheme) and the custom-fallback parameter.
- `src/app/auth/callback/__tests__/route.test.ts`: new case asserting the backslash bypass is rejected.
- `src/components/auth/__tests__/auth-card.test.tsx`: new file — sanitized vs. safe `next` redirect after password sign-in, signup with/without an active session, and that the forgot-password request now points at `/auth/callback?next=/reset-password`.
- `src/components/auth/__tests__/reset-password-card.test.tsx`: new file — expired-link state with no session, mismatched-password rejection, successful `updateUser` + redirect, and surfacing an `updateUser` error.
- `src/lib/hooks/__tests__/use-reminders.test.ts`: new cases confirming an approved reminder is dropped from a `status: "suggested"`-filtered list on success, and put back if the approval request fails.

### Remaining Concerns
- No P0 issues found. The three P1s above are fixed and tested.
- Delete-account and reminder-edit confirmation modals don't dismiss on Escape or backdrop click (P2/P3, only their own Close/Cancel buttons work) — worth centralizing into a shared dismiss hook in a future pass; not fixed today to keep this change set focused on the P1 auth/reminders issues.
- `notification-preferences-card.tsx` + its test are dead code, superseded by `notification-preferences.tsx` — safe to delete in a future pass (P4).
- Owner action still recommended (dashboard setting, not code): enable leaked-password protection in Supabase Auth → Policies for `clausly-prod`.
- `npm audit` reports a moderate/high-severity PostCSS advisory reachable only through Next.js's bundled dependency; the only fix path is a Next.js 16 major upgrade, which is out of scope for a targeted daily pass — flagging for a deliberate, tested upgrade rather than attempting it here.
- No E2E/browser test harness exists yet — flows were verified by reading route/component code and adding/running targeted unit + component tests. Playwright remains a reasonable future investment, especially now that the auth flows (signup/login/reset) have more surface area worth covering end-to-end.

### PR/Branch
- Branch: `claude/upbeat-newton-f5ki7h`
- PR: opened against `main` (see PR description for link)

## 2026-09-16

### Quality Gates
- Build: pass
- Typecheck: pass (`tsc --noEmit`)
- Lint: pass (`next lint`, no warnings)
- Unit tests: pass (599/599, 108 files, vitest — 10 new)
- E2E: none configured (still no Playwright in this repo)

### Issues Found
- **P2 (billing bypass):** `document_exports` had a `SELECT`-only RLS policy with no `INSERT` policy. Every insert from the export route's request-scoped client (`recordExportAudit` in `src/app/api/documents/[id]/export/route.ts`) was silently rejected by RLS and swallowed by its own try/catch, so `getExportUsage()`/`canExport()` always saw 0 exports — free-plan users could export past the stated 5-per-30-days limit indefinitely.
- **P2 (data correctness):** `ReminderEditModal`'s `dateForInput` re-parsed the API's display-formatted date ("Jan 5, 2026") with `new Date()`, which V8 interprets in the browser's local timezone, then serialized with `.toISOString()` (UTC). For any user in a timezone ahead of UTC, the "Fire date" field showed the day *before* the reminder's real scheduled date.
- **P2 (state corruption):** `useReminders().dismiss()` captured the whole pre-mutation `reminders` array as its rollback snapshot. `PastRemindersArchiveCard`'s "archive all" action fires a batch of concurrent `dismiss()` calls via `Promise.all`; if any one delete in the batch failed, its rollback restored the *entire* pre-batch array, silently reinstating rows whose delete had already succeeded server-side.
- **P2 (stale sibling UI):** `AnalysisGate`'s refresh effect compared the live poll status to the original `initialStatus` prop (fixed at mount) instead of the previous poll. A document that starts already `failed`, gets retried, and fails again lands back on the same status it started with, so the comparison was always equal and `notifyDocumentsChanged()`/`router.refresh()` never fired — sibling document lists (dashboard, command palette) never resynced after a repeat failure.
- **P2 (upload correctness):** `.txt` uploads had no content validation, unlike pdf/docx/png/jpg (all checked by magic number). A binary file renamed to `.txt` (e.g. a PDF) was accepted and later silently mis-decoded as garbled text during analysis instead of failing with a clear error.
- **P1→fixed as P2 in practice:** `/api/documents/[id]/reanalyze` had no `maxDuration` export, unlike every other route that runs analysis (`upload`, `admin/recover-stuck-analyses`). A slow/scanned document retried via "Re-analyze" could have its function killed mid-run under the platform default duration, leaving the document stuck at `analyzing` until the 10-minute stuck-analysis cron reclaimed it.
- **P2/P3 (defense-in-depth):** Several routes relied solely on RLS rather than an explicit `user_id` scope on top of it — `GET /api/documents`, `getDocumentDetail` (document/clause/date/reminder queries), `POST /api/seed-demo`'s empty-portfolio count, and the document-title lookup in `POST /api/ask/portfolio`. Not currently exploitable (RLS policies in `20260604000100_contract_data_layer.sql` correctly scope every table to `auth.uid() = user_id`, confirmed against the live `clausly-prod` schema), but each would become a cross-user leak if a future RLS policy ever regressed.
- **P4:** `src/lib/notifications/supabase-service.ts` (builds the service-role Supabase client) was missing the `import "server-only"` guard present on its twin `src/lib/supabase/service.ts`. Not currently imported from client code, but nothing would have caught it at build time if it were.
- Reviewed dialog dismissal consistency across the app (following up on prior runs' "closes on Escape/backdrop" work): `UploadModal` — the primary upload flow — had no Escape handling, no focus trap, and no `role="dialog"`, the biggest gap found. `CompareWithButton` still lacks Escape dismissal (has backdrop-click); no dialog besides `share-dialog.tsx` traps Tab focus. Judged P3, not fixed today beyond `UploadModal` (see below) to keep this run focused.
- Full read-only security pass over all 34 `src/app/api/**/route.ts` handlers, `middleware.ts`, the public `/api/shares/[token]` route, and both webhook routes (Stripe + Resend/notifications): no P0/P1 exploitable cross-user access or auth-bypass found. `safe-next-path.ts` is used everywhere a redirect target comes from user input; no service-role credentials are reachable from `"use client"` code; webhooks verify signatures before trusting payloads.

### Fixes Completed
- `supabase/migrations/20260916000100_document_exports_insert_policy.sql`: adds the missing `INSERT` RLS policy on `document_exports` (`auth.uid() = user_id`), applied directly to `clausly-prod` and verified live. Export-usage tracking (and therefore the free-plan export limit) now actually works.
- `src/components/dashboard/reminders/reminder-edit-modal.tsx`: `dateForInput` now parses the known "Jan 5, 2026"-style API format directly (month-name lookup → `YYYY-MM-DD`) instead of round-tripping it through a timezone-sensitive `Date` parse, falling back to the old logic for any unrecognized format.
- `src/lib/hooks/use-reminders.ts`: `dismiss()` now captures only the single reminder being removed and reinserts just that item (via a functional update against current state) on failure, instead of overwriting the whole list with a stale pre-batch snapshot.
- `src/components/dashboard/analysis-gate.tsx`: the refresh effect now compares against the previous poll's status (tracked in a ref) instead of the immutable `initialStatus` prop, so a retry that fails again still triggers `notifyDocumentsChanged()`/`router.refresh()`.
- `src/lib/upload/pdf-signature.ts`: new `looksLikeTextContent()` — rejects any NUL byte and caps other non-whitespace control bytes at 5% of a sniffed 8KB prefix (same heuristic git itself uses for binary detection). Wired into `.txt` upload validation in `src/app/api/upload/route.ts`, with a dedicated "This file doesn't look like plain text." error message.
- `src/app/api/documents/[id]/reanalyze/route.ts`: added `export const maxDuration = 300`, matching upload/recovery-cron.
- `src/components/dashboard/upload-modal.tsx`: added Escape-to-close, a Tab focus trap, initial-focus-on-open, and `role="dialog"`/`aria-modal`/`aria-labelledby`, matching the pattern already used by `share-dialog.tsx`.
- Defense-in-depth `user_id` scoping added on top of RLS: `src/app/api/documents/route.ts` (GET list), `src/lib/db/documents.ts` (`getDocumentDetail`, now takes an optional `userId` threaded from both call sites — the API route and the SSR document detail page), `src/app/api/seed-demo/route.ts`, `src/app/api/ask/portfolio/route.ts`. Pure additive filters; no behavior change for legitimate users, verified by the full existing test suite still passing.
- `src/lib/notifications/supabase-service.ts`: added the missing `import "server-only"`.

### Tests Added/Changed
- `reminder-edit-modal.test.tsx`: new case renders with a display-formatted `fireOn` under `TZ=Asia/Kolkata` and asserts the date input shows the correct calendar date; confirmed it fails against the pre-fix code (showed the wrong day).
- `use-reminders.test.ts`: new case fires two concurrent `dismiss()` calls (mirroring the real "archive all" batch), resolves one success and one failure, and asserts the successful removal isn't reinstated; confirmed it fails against the pre-fix code.
- `analysis-gate.test.tsx`: new case retries a `failed` document and has the retry fail again, asserting `notifyDocumentsChanged` still fires; confirmed it fails against the pre-fix code.
- `upload-modal.test.tsx`: new case asserts Escape closes the modal.
- `pdf-signature.test.ts`: new `looksLikeTextContent` cases (plain text, empty, NUL byte, dense control bytes, tolerated whitespace).
- `upload/route.test.ts`: new case uploads a NUL-byte-laden buffer as `lease.txt` and asserts the specific rejection message.

### Remaining Concerns
- No P0 issues found; the P2s above are fixed and tested (or, for the RLS migration, verified live against `clausly-prod`).
- `CompareWithButton` still lacks Escape dismissal (P3); no dialog besides `share-dialog.tsx`/`upload-modal.tsx` traps Tab focus (P3) — worth a shared focus-trap hook in a future pass instead of the third copy-pasted implementation.
- Supabase advisors unchanged from prior runs: `vector` extension in `public` schema, `delete_account` callable by `authenticated` (verified safe — checks `auth.uid() = target_user_id` internally), leaked-password protection still disabled (dashboard setting, owner action). `npm audit`'s moderate/high findings (vitest, esbuild dev server, postcss) all require a Next.js 16 or Vitest 5 major bump to clear — still out of scope for a targeted daily pass.
- The repo's local migration files (18) still outnumber what Supabase's migration-history table reports as applied (3, after today's) — confirmed again this is bookkeeping drift, not a schema gap: every table these migrations create exists on `clausly-prod` with RLS enabled, spot-checked via `list_tables`/`list_migrations`. Worth a real `supabase db push`-based reconciliation in a future pass so the history table stops undercounting, but not urgent.
- No E2E/browser test harness exists yet — flows were verified by reading route/component code and adding/running targeted unit + component tests, plus live checks against `clausly-prod` via Supabase's read-only advisor/schema tools (no data written except the one RLS policy migration).

### PR/Branch
- Branch: `claude/upbeat-newton-pcaigp`
- PR: opened against `main` (see PR description for link)

## 2026-09-17

### Quality Gates
- Build: pass
- Typecheck: pass (`tsc --noEmit`)
- Lint: pass (`next lint`, no warnings)
- Unit tests: pass (596/596, 109 files, vitest — 7 new)
- E2E: none configured (still no Playwright in this repo)

### Issues Found
- **P2:** The ⌘K command palette (`command-palette.tsx`) displays an "Esc" keyboard hint next to its search input, but no Escape handler was ever wired up — pressing Escape did nothing, contradicting the UI's own affordance. The component also had zero test coverage and no `role="dialog"`/`aria-modal`, unlike every other dialog in the app.
- **P2:** `useReminders().approve()` had the same "stale full-array rollback" bug already found (and fixed on an unmerged PR) in `dismiss()`: it captured the whole pre-mutation `reminders` array before its optimistic update and restored that entire snapshot on failure. Concrete failure: approve one reminder while dismissing another in the same list (both plausible from `/dashboard/reminders` or `DocumentRemindersSection`); if the approve request fails, its rollback silently reinstates the reminder that was just successfully dismissed. `dismiss()` has the identical bug on this branch (the fix for it hasn't merged yet), so both were fixed together with one shared rollback helper.
- **P2:** `/dashboard/insights`'s "Notice windows you need to hit" cards render `in {daysAway} days` unconditionally. Once a suggested-or-approved-but-not-yet-sent notice reminder's fire date passes (a real, reachable state — the filter is `status !== "sent"`), the card reads "in -3 days" instead of the "X days late" phrasing already used consistently on the reminders page and document detail view. Confusing copy on the page whose core value prop is surfacing opt-out deadlines.
- **P3 (defense-in-depth):** `listDocuments()` and `listReminders()` (`src/lib/db/documents.ts`, `src/lib/db/reminders.ts`) — used directly by the dashboard, insights, compare, and document-detail SSR pages — relied solely on RLS with no explicit `user_id` scope, unlike the pattern already established elsewhere in the codebase (and in the still-unmerged PR that added it to `getDocumentDetail`/several API routes). Not currently exploitable (RLS correctly scopes both tables), but a hardening gap on two of the highest-traffic pages.
- **P4 (dead code):** `listDocumentRows()` (`src/lib/db/documents.ts`) was exported but had zero callers anywhere in the repo. `src/components/marketing/problem-solution.tsx` (171 lines) was likewise fully unreferenced.
- A broader adversarial pass (insights aggregation, settings persistence, duplicate-submission guards on every form, mobile layout at 375px for dialogs/modals, and ownership/validation on every API route not already covered by open PR #82) found nothing else concrete worth reporting — duplicate-submission is guarded everywhere via a pending/saving disabled state, mobile dialog widths are all fluid with safe gutters, and every other route scopes its queries by `user_id` and validates input.
- Two PRs from prior daily runs are still open and unmerged, awaiting owner review: #81 (Escape-to-close on the compare picker) and #82 (export-limit RLS bypass, reminder-date timezone bug, the `dismiss()` half of this run's rollback bug, stuck-analysis UX, upload hardening). Both are green (lint/typecheck/tests/build) and mergeable against current `main`. Not re-implemented here to avoid duplicate/conflicting work; today's fixes are additive and independent.
- Supabase security advisors re-checked against `clausly-prod`: no new findings (`vector` extension in `public` schema, `delete_account` callable by `authenticated` — both previously reviewed and judged safe; leaked-password protection still disabled — dashboard setting, owner action, not code). `npm audit`'s remaining moderate/high PostCSS finding still only resolves via a Next.js 16 major bump — deferred as in every prior run.

### Fixes Completed
- `src/components/dashboard/command-palette.tsx`: wired `useDismissOnEscape` and added `role="dialog"`/`aria-modal`/`aria-label` to match the app's other dialogs.
- `src/lib/hooks/use-reminders.ts`: added a shared `restoreReminder()` helper that rolls back only the single reminder a failed `approve()`/`dismiss()` was mutating (re-inserting it if the optimistic update had removed it), instead of overwriting the whole list with a stale snapshot that could clobber an unrelated, already-succeeded mutation.
- `src/app/dashboard/insights/page.tsx`: notice-window cards now show "N days late" once `daysAway` goes negative, matching the phrasing used on `/dashboard/reminders` and the document detail view.
- `src/lib/db/documents.ts` / `src/lib/db/reminders.ts`: `listDocuments()`/`listReminders()` now add an explicit `.eq("user_id", user.id)` on top of RLS. Removed the dead `listDocumentRows()` export.
- Deleted the unreferenced `src/components/marketing/problem-solution.tsx`.

### Tests Added/Changed
- `src/components/dashboard/__tests__/command-palette.test.tsx` (new): Escape closes the palette (and is a no-op while closed), dialog semantics are exposed, backdrop click closes while an inside click doesn't. Confirmed 3 of 4 fail against the pre-fix component.
- `src/lib/hooks/__tests__/use-reminders.test.ts`: two new cases — a failed `approve()` no longer reinstates a different reminder that a concurrent `dismiss()` just removed, and a failed `dismiss()` no longer undoes a different reminder's successful `approve()`. Confirmed both fail against the pre-fix rollback logic.
- `src/app/dashboard/insights/__tests__/page.test.tsx`: new case seeds an overdue "Notice" reminder and asserts the card reads "days late", not a negative day count. Confirmed it fails against the pre-fix copy.

### Remaining Concerns
- No P0 issues found. No new P1s.
- PRs #81 and #82 remain open, green, and mergeable — still awaiting the owner's review; the owner should merge whichever lands first, since #82 and today's `use-reminders.ts` change both touch `dismiss()`'s rollback (same intent, will need a trivial conflict resolution on merge, not a behavior conflict).
- Same recurring items as every prior entry, unchanged: `vector` extension in `public` schema (low-risk, non-trivial migration), `delete_account` callable by `authenticated` (verified safe/intentional), leaked-password protection disabled (owner action in Supabase Auth → Policies, not code), `npm audit` PostCSS finding blocked on a Next.js 16 major bump.
- No E2E/browser test harness exists yet. This has now been logged as a remaining concern in every entry since 2026-09-03 without being acted on — worth a deliberate future pass to stand up a minimal Playwright config and a handful of smoke specs (login, upload, approve-reminder) rather than continuing to defer it indefinitely.

### PR/Branch
- Branch: `claude/upbeat-newton-8mrzzl`
- PR: opened against `main` (see PR description for link)

## 2026-09-18

### Quality Gates
- Build: pass
- Typecheck: pass (`tsc --noEmit`)
- Lint: pass (`next lint`, no warnings)
- Unit tests: pass (591/591, 107 files, vitest — 2 new)
- E2E: none configured (still no Playwright in this repo)

### Issues Found
- **P2:** `dateForInput` in the reminder edit modal (`reminder-edit-modal.tsx`) parsed the display-formatted `fireOn` string (e.g. `"Sep 20, 2026"`, always rendered in UTC by `formatDate` in `adapters.ts`) with a plain `new Date(value)`, which JS interprets as *local* midnight. For any user in a timezone east of UTC (verified with `Asia/Tokyo` and `Europe/Berlin`), this pre-filled the "Fire date" field one day earlier than the real date. For an approved reminder due *today*, the shifted value then tripped the past-date guard and blocked the user from saving *any* edit — even just a title or time change — with "Reminders can't be saved with a date that's already passed."
- **P2/P3:** `UploadModal` had no handling for a request rejected before it reached our own validation (e.g. a platform-level 413 with a non-JSON body). `response.json().catch(...)` silently fell back to a bare "Upload failed." with no indication of why, for exactly the case — a large file — where a specific reason is most useful. (App-level rejections for files over the stated 25 MB limit already returned a clear message; this only affected the non-JSON-body case.)
- **Infra drift (no app-code impact):** `clausly-prod`'s migration history had `20260916141909_document_exports_insert_policy` (an INSERT policy on `document_exports` for `authenticated`, required by `POST /api/documents/[id]/export`, which writes via the user's session client) applied directly to the database with no matching file in `supabase/migrations/`. A fresh environment built from the repo's migrations alone would be missing this policy and exports would silently fail to record. Reconfirmed via Supabase advisors: no new security/performance findings beyond the already-documented, judged-intentional ones (`delete_account` SECURITY DEFINER, `vector` extension in `public`, leaked-password protection disabled — dashboard setting).
- Explore-agent audit of upload, reminders, and Ask/QA flows surfaced further P2/P3 items not fixed today (see Remaining Concerns): suggested-question polling can re-trigger generation and burn daily Q&A quota just from opening a document; a failed Ask answer still consumes quota; the reminders page can show an error banner and the "all caught up" empty state at the same time; an optimistic dismiss/approve race in `use-reminders.ts` can resurrect an already-dismissed reminder on an unrelated failed request. No P0/P1s and no cross-user data-scoping gaps found — every reminder/document/suggestion query read was `.eq("user_id", …)`-scoped.
- **Process note:** `docs/QUALITY_LOG.md` has no entries between 2026-09-09 and today, even though six PRs merged in that window are titled "Daily quality run" (#66-#75, #80). Those runs did real, tested work (see their commit messages) but didn't append a log entry as this routine requires. Flagging so future runs don't skip this step.

### Fixes Completed
- `reminder-edit-modal.tsx`: `dateForInput` now parses the non-`YYYY-MM-DD` fallback as UTC (`` `${value} UTC` ``) instead of local time, fixing the off-by-one and the resulting false past-date block.
- `upload-modal.tsx`: extracted the duplicated upload-error handling (file upload + pasted text) into one `parseUploadError` helper, which now gives a specific "too large to upload" message when a non-JSON error body arrives with a 413 status, instead of the generic "Upload failed."
- `supabase/migrations/20260916141909_document_exports_insert_policy.sql`: added the migration file matching the policy already live on `clausly-prod` (pure `CREATE POLICY`/`GRANT`, idempotent, no database change — closes the repo/prod drift).

### Tests Added/Changed
- `reminder-edit-modal.test.tsx`: new case rendering with `TZ=Asia/Tokyo` and a `"Sep 20, 2026"`-style `fireOn`, asserting the date input pre-fills `2026-09-20` (fails on the old code, showing `2026-09-19`).
- `upload-modal.test.tsx`: new case asserting a 413 response with a non-JSON body surfaces "too large to upload" instead of the generic "Upload failed."

### Remaining Concerns
- No P0 issues found; the two P2s above are fixed and tested.
- Suggested-question generation has no in-flight guard (`api/documents/[id]/suggested-questions/route.ts`), so the client's polling can schedule several duplicate generation runs — each counted against the daily Q&A quota — from a single document view. Worth a dedicated pass to add a "pending" state instead of only checking for completed results.
- A failed Ask/QA answer still records a usage row that counts toward the daily limit, while the client hides the failure from the user — inconsistent charging for errors.
- `dashboard/reminders/page.tsx` can render its error banner and the "all caught up" empty state together on a failed fetch.
- `use-reminders.ts`'s optimistic approve/dismiss rollback replaces the whole list on failure, which can resurrect an unrelated reminder that was validly dismissed/approved in the meantime by a second in-flight request.
- The 25 MB upload limit advertised in the UI and enforced in `api/upload/route.ts` is not proven reachable in production — Node.js serverless functions on Vercel are commonly capped well below that at the platform level, independent of app code, which would make today's file-size validation partially unreachable for large files. Confirming the actual deployed limit and, if it's below 25 MB, deciding between lowering the advertised/enforced limit or moving to a direct-to-storage upload path is an architecture-level call for the owner, not something to guess at in a targeted daily fix.
- Six prior "Daily quality run" PRs (#66-#75, #80) merged between 2026-09-09 and 2026-09-15 without a matching `docs/QUALITY_LOG.md` entry (see Process note above).
- Longstanding, previously-documented items unchanged: leaked-password protection still disabled (owner action, Supabase dashboard), `vector` extension still in `public` schema, no Playwright/E2E harness, and the Next.js/vitest major-version bumps needed to clear the remaining `npm audit` findings (postcss via Next 16, vitest 5) are still out of scope for a targeted pass.

### PR/Branch
- Branch: `claude/upbeat-newton-3c65cz`
- PR: opened against `main` (see PR description for link)

## 2026-09-19

### Quality Gates
- Build: pass
- Typecheck: pass (`tsc --noEmit`)
- Lint: pass (`next lint`, no warnings)
- Unit tests: pass (611/611, 110 files, vitest — 3 new)
- E2E: none configured (still no Playwright in this repo)

### Issues Found
- **P2:** `/dashboard/reminders` could show its inline fetch-error banner ("Unable to load reminders.") and the "No suggestions right now. Clausly's caught up." empty state at the same time for the same tab. `useReminders()` clears the list to `[]` on a failed fetch and sets `error`, but the page only guarded the loading state, not the error state, before falling through to the empty-state render — so a real backend error was visually indistinguishable from "you're all caught up," undercutting the one thing this page exists to communicate accurately.
- **P2 (quota/billing correctness):** Neither `/api/documents/[id]/suggested-questions` nor `/api/ask/portfolio/suggested-questions` guarded against concurrent generation. Both endpoints are polled by the client every 2.5s (`document-view.tsx`, `portfolio-ask.tsx`) while a suggestion generation job runs in the background via `after()`. Since generation (an embedding call plus up to two OpenAI calls, each with a 60s timeout) routinely takes longer than one poll interval, every poll landing before the first job persisted its result independently passed the cache-miss check and kicked off its own full generation — each one inserting its own `usage_metrics` row against the user's daily Q&A quota. A single document view could silently burn several quota slots for what the UI presents as one suggestion fetch. This was called out as a remaining concern in the 2026-09-18 entry without a fix; today's run finally addressed it.

### Fixes Completed
- `src/app/dashboard/reminders/page.tsx`: the empty-state render now requires the absence of a fetch error, so a genuine error is no longer masked by (or shown alongside) the "caught up" copy.
- `supabase/migrations/20260919120000_suggestion_generation_lock.sql`: added a nullable `generating_at` column to `document_suggestions` and `portfolio_suggestions` (applied live to `clausly-prod`; advisors re-checked, no new findings).
- `src/app/api/documents/[id]/suggested-questions/route.ts` and `src/app/api/ask/portfolio/suggested-questions/route.ts`: before kicking off generation, the route now claims the lock (`generating_at = now()`) after passing the Q&A rate-limit gate. A poll that lands while a lock less than 4 minutes old is present returns `{ pending: true }` immediately instead of re-checking the gate and starting another generation/usage charge. The lock is cleared on both successful persistence and on a caught generation failure, so a crashed or errored job doesn't permanently block retries. `src/lib/supabase/types.ts` updated to match the new column.

### Tests Added/Changed
- `src/app/dashboard/reminders/__tests__/page.test.tsx` (new): asserts a fetch error renders the error message and not the "caught up" empty state; confirmed it fails against the pre-fix page.
- `src/app/api/documents/[id]/suggested-questions/__tests__/route.test.ts` and `src/app/api/ask/portfolio/suggested-questions/__tests__/route.test.ts`: new case holds generation open on a deferred embedding-provider promise, issues a second request while the first is still in flight, and asserts only one `usage_metrics` row and one persisted suggestions row exist once generation completes. Confirmed both fail (2 usage rows) against the pre-fix routes.

### Remaining Concerns
- No P0/P1 issues found; the two P2s above are fixed and tested.
- A failed Ask/QA answer still records a usage row that counts toward the daily limit while the client hides the failure from the user (from the 2026-09-18 entry) — not addressed today; still worth a dedicated pass.
- The generation lock is a best-effort DB row, not a fully atomic distributed lock — a request racing between the lock-read and lock-write on two different warm instances could in principle still double-fire once. This is a large reduction (the common single-tab polling case, which was the actual reported failure mode, is now fully deduped) rather than a perfect guarantee; a `select ... for update`-style conditional write would close the remaining gap if it's ever observed in practice.
- Same recurring items as every prior entry: `vector` extension in `public` schema, `delete_account` SECURITY DEFINER (verified safe/intentional), leaked-password protection disabled (owner action, Supabase dashboard), `npm audit` PostCSS finding blocked on a Next.js 16 major bump, no Playwright/E2E harness.

### PR/Branch
- Branch: `claude/upbeat-newton-suphbo`
- PR: opened against `main` (see PR description for link)

## 2026-09-20

### Quality Gates
- Build: pass
- Typecheck: pass (`tsc --noEmit`)
- Lint: pass (`next lint`, no warnings)
- Unit tests: pass (609/609, 109 files, vitest — 1 new)
- E2E: none configured (still no Playwright in this repo)

### Issues Found
- **P2:** `getQaUsage` (`src/lib/billing/qa-rate-limit.ts`) counted every `usage_metrics` row in the rolling 24h window regardless of `status`, so a Q&A answer that failed mid-stream (`status: "failed"`, recorded in `src/app/api/documents/[id]/ask/route.ts` and `src/app/api/ask/portfolio/route.ts` on a provider error) still consumed one of the user's daily Q&A questions even though they received no answer. This was flagged as a known remaining concern in the 2026-09-19 log entry (open PR #85) and confirmed still present on `main`.
- Reviewed PR #85 (`claude/upbeat-newton-suphbo`, open, green, mergeable): it already fixes the reminders-page error/empty-state overlap and the suggested-question polling double-charge noted in earlier entries. Not duplicated here — left for the owner to merge.
- Explore-agent audit of reminders, upload, analysis, document detail, auth, and every user-data-scoped API route found no other P0-P2 issues: ownership scoping, past-date guards, optimistic-update rollback, and auth checks all held up under review.
- Supabase advisors (security + performance) on `clausly-prod` show only the same three long-standing, already-judged-acceptable security warnings, plus 9 unindexed foreign keys and 7 unused indexes (new observation, informational-only — no evidence of an actual performance problem at current traffic, not acted on today).

### Fixes Completed
- `src/lib/billing/qa-rate-limit.ts`: `getQaUsage` now excludes rows with `status: "failed"` from both the quota count and the `resetsAt` calculation, so a failed answer no longer costs the user a question.

### Tests Added/Changed
- `src/lib/billing/__tests__/qa-rate-limit.test.ts`: new case seeding one failed and one completed `qa_question` row, asserting only the completed one counts toward usage. Confirmed it fails against the pre-fix query (reported `used: 2` instead of `1`).

### Remaining Concerns
- No P0/P1 issues found or introduced.
- PR #85 remains open, green, and mergeable — still awaiting owner review.
- New, informational-only: 9 foreign keys without a covering index and 7 unused indexes on `clausly-prod` (Supabase performance advisor). Low priority at current scale; worth revisiting if query latency becomes a concern.
- Longstanding, unchanged: leaked-password protection disabled (Supabase dashboard setting), `vector` extension in `public` schema, `delete_account` SECURITY DEFINER callable by `authenticated` (verified intentional), no Playwright/E2E harness, Next.js 16/vitest 5 major bumps needed to clear remaining `npm audit` findings, and the unconfirmed production reachability of the 25 MB upload limit versus Vercel's platform body-size cap.

### PR/Branch
- Branch: `claude/upbeat-newton-egi4e9`
- PR: opened against `main` (see PR description for link)

## 2026-09-21

### Quality Gates
- Build: pass
- Typecheck: pass (`tsc --noEmit`)
- Lint: pass (`next lint`, no warnings)
- Unit tests: pass (612/612, 109 files, vitest — 4 new)
- E2E: none configured (still no Playwright in this repo)

### Issues Found
- **P2:** `/dashboard/settings`'s profile-load `useEffect` (`page.tsx`) had no error handling at all: a thrown `fetch` (network failure) was an unhandled rejection, and a non-2xx response was silently swallowed. Either way the page was left showing the hardcoded `fallbackProfile` (`"Demo User"` / `demo@clausly.app`, `mockMode: true`) with no indication anything had failed — a real, logged-in user hitting a transient 500 would see their own settings replaced by demo data and a "Mock mode: connect Supabase to edit your profile" message that's actively wrong for their situation, with editing silently disabled.
- **P2:** Settings → Activity's "View resource" link for a `document.deleted` audit event (`activity-timeline.tsx`) pointed at `/dashboard/documents/{id}`, which 404s once the document (and its row) are actually gone — `hrefForEvent` only branched on `resourceType`, not `action`.
- **P2:** `ClauseLibrary`'s infinite-scroll `loadMore()` (`clause-library.tsx`) had no staleness guard, unlike the main filter-search effect (which uses `AbortController`). Concrete failure: user scrolls to trigger "load more" under filter set A, then changes a filter/search term before that request resolves; the stale filter-A page then gets merged (`mergeClauses`) onto the freshly-fetched filter-B list, showing clauses that don't match the currently displayed filters.
- **P3:** `ExportButton`'s dropdown (`export-button.tsx`) was `absolute right-0` with a fixed `w-[260px]`, anchored to a small button that sits near the left edge of the document detail action bar. At ~375px width the panel's left edge lands well off the left of the viewport, making the export menu partly unusable on mobile.
- **P1/P2 (found, not fixed today — documented instead):** Explore-agent audit of the clause library, contract compare, export, shareable links, audit log, and onboarding tour surfaced that the onboarding tour's steps 3 ("Skim the clauses") and 4 ("Approve a reminder") never spotlight anything in production. `TourOverlay` (mounted once in `dashboard/layout.tsx`) looks up `[data-tour="clauses"]`/`[data-tour="reminders"]` by `querySelector`, but those attributes only exist on `/dashboard/documents/[id]` (Clauses tab) and `/dashboard/reminders` respectively — pages the tour never navigates the user to. A fresh user clicking through the tour from `/dashboard` gets steps 1–2 highlighted correctly, then two floating tooltips with no spotlight and no way to know where to go, before the tour marks itself complete. The existing test (`tour-overlay.test.tsx`) masks this by rendering all four `data-tour` targets in one DOM tree, which doesn't reflect the real, multi-page layout. Not fixed today: a correct fix means either driving real cross-page navigation from the tour (needs a real document id + tab state, and a design decision about forcibly navigating a user away from wherever they are) or re-scoping the tour to the current page only — both are product/UX decisions, not a small targeted fix, so this is being documented for a dedicated future pass rather than patched today. Re-verified the clause deep-link ("View in document" from `/dashboard/clauses`) that an earlier read of this code looked broken at first glance: `DocumentView` does correctly read `?clause=` from `window.location.search` on mount and switches to the Clauses tab — that path already works.
- Also re-checked and confirmed correct, no changes needed: `safeNextPath`-guarded redirects (login/signup/OAuth callback) are consistently applied and reject `//`-style open-redirect attempts; `createServiceSupabaseClient` is `server-only` and every caller (admin cron routes, webhooks, share resolution) gates on a bearer secret or the user's own session before using it; `/api/admin/*` routes are secret-gated, not just authenticated.
- Supabase advisors re-checked against `clausly-prod`: no new security findings (`vector` extension in `public`, `delete_account` SECURITY DEFINER, leaked-password protection disabled — all previously reviewed/judged intentional or owner-action). Performance advisor lists 9 unindexed FKs and 7 unused indexes, all INFO-level and pre-existing; not addressed today as low-value churn for a targeted pass.
- Confirmed via the GitHub API that PRs #85 (reminders error/empty-state clash, suggestion-quota double-charge) and #86 (failed Q&A answers no longer consuming quota) are still open, green, and unmerged from the last two days — they already cover three items that would otherwise have been re-reported today (suggested-questions in-flight guard, failed-Ask quota charging, reminders page error/empty-state clash), so those were intentionally not re-implemented here.
- Migration bookkeeping drift, still present: `clausly-prod`'s applied-migration history includes `20260919142405_suggestion_generation_lock`, applied ahead of PR #85 merging, but PR #85's own migration file uses a different timestamp (`20260919120000_suggestion_generation_lock.sql`) for the same change — will need a trivial rename/reconciliation whenever #85 is merged so the filename matches what's already live on prod.

### Fixes Completed
- `src/app/dashboard/settings/page.tsx`: profile load now catches fetch/response failures, shows a dedicated "Couldn't load your profile" banner with a Retry button, and no longer disables the form under a misleading "Mock mode" label when the real cause is a failed request.
- `src/components/dashboard/audit/activity-timeline.tsx`: `hrefForEvent` returns `null` for `document.deleted` events instead of linking to the now-deleted document's detail page.
- `src/components/dashboard/clauses/clause-library.tsx`: added a `filtersVersion` ref that increments whenever the search/category/risk filters change; `loadMore()` snapshots the version at request start and discards (does not merge) its result if the filters changed while the request was in flight.
- `src/components/dashboard/document-actions/export-button.tsx`: dropdown now anchors `left-0` (flipping to `right-0` at `sm:`) with `max-w-[calc(100vw-2rem)]`, so it stays on-screen at narrow widths instead of extending off the left edge.

### Tests Added/Changed
- `settings/__tests__/page.test.tsx`: two new cases — a failed profile fetch shows the retry banner (not the mock-mode message) and disables Save; clicking Retry re-fetches and clears the banner on success. Confirmed both fail against the pre-fix code.
- `audit/activity-timeline.test.tsx`: new case for a `document.deleted` event asserting no "View resource" link renders (shows the truncated ID instead). Confirmed it fails against the pre-fix code.
- `clauses/__tests__/clause-library.test.tsx`: new case simulates a slow "load more" request that resolves only after the risk filter changes underneath it, and asserts the stale page's clause is never shown. Confirmed it fails against the pre-fix code. (Also added a missing `cleanup()` to this file's `afterEach` — without it, prior tests' unmounted-but-still-rendered filter buttons collided with the new test's `getAllByRole(...)[0]` lookup.)

### Remaining Concerns
- No P0 issues found. One P1 found and intentionally left unfixed: the onboarding tour's clause/reminder steps don't highlight anything (see Issues Found) — needs a scoped design decision, not a same-day patch; recommend either constraining the tour to what's visible on the current page or giving `TourOverlay` real document/tab data plus explicit navigation between steps.
- PRs #85 and #86 remain open, green, and unreviewed for 1-2 days — recommend the owner merge both (they're independent, no conflicting changes).
- CSS-only mobile fix to `ExportButton` was not covered by an automated test (jsdom has no real layout engine to assert on); recommend a manual check at ~375px if this component changes again.
- Same longstanding items as every prior entry: `vector` extension in `public`, `delete_account` SECURITY DEFINER (judged safe/intentional), leaked-password protection disabled (owner action, Supabase dashboard), no Playwright/E2E harness, `npm audit` findings blocked on Next.js 16/Vitest 5 major bumps, migration bookkeeping drift (see Issues Found), and `CompareWithButton`'s missing Escape dismissal (P3).

### PR/Branch
- Branch: `claude/upbeat-newton-e5jvjw`
- PR: opened against `main` (see PR description for link)

## 2026-09-22

### Quality Gates
- Build: pass
- Typecheck: pass (`tsc --noEmit`)
- Lint: pass (`next lint`, no warnings)
- Unit tests: pass (612/612, 109 files, vitest — 4 new)
- E2E: none configured (still no Playwright in this repo)

### Issues Found
- **P1 (billing correctness):** `DELETE /api/profile` (account deletion) never canceled the user's Stripe subscription. `delete_account`'s `auth.users` delete cascades to `public.users` and then `billing_customers` (`on delete cascade`), destroying the only mapping from the user to their `stripe_customer_id` before any cancellation could happen. A Pro user deleting their account kept their subscription active and kept being billed monthly, with no remaining way for the app (or, without manual Stripe-dashboard digging, the owner) to find and stop it.
- **P2 (billing correctness, not fixed today):** The Stripe webhook (`src/app/api/billing/webhook/route.ts`) only handles `checkout.session.completed` and `customer.subscription.deleted`. It has no handler for `invoice.payment_failed` or `customer.subscription.updated` (`past_due`/`unpaid`), so a lapsed/failed-payment Pro subscription leaves `subscription_tier` at `pro` indefinitely until Stripe's retry schedule fully exhausts and deletes the subscription (if ever) — the user keeps Pro-tier access despite non-payment in the meantime. Needs a deliberate pass (new webhook branch + a decision on what tier/UX a `past_due` user gets) rather than a same-day fix bundled with the P1 above.
- **P3 (not fixed today):** `getOrCreateStripeCustomer` (`src/lib/billing/stripe.ts`) has a race: two concurrent checkout requests with no existing `billing_customers` row both create a Stripe customer and both try to `insert`; the second insert throws (unique `user_id`), surfacing as a generic "Checkout could not be started" error even though a real (now orphaned) Stripe customer was created. Rare (needs a double-click/double-tab), and a proper fix (upsert + re-read) touches a small hand-written Supabase type shim used for test mocking — deferred rather than rushed.
- Investigated the onboarding-tour issue flagged (but not fixed) in PR #87: confirmed steps 3–4 (`TOUR_STEPS` in `src/components/onboarding/tour-overlay.tsx`) target `[data-tour="clauses"]`/`[data-tour="reminders"]`, which only exist on `/dashboard/documents/[id]` and `/dashboard/reminders` respectively — routes the tour never navigates the user to. Not a selector bug; the tour's "Next" never moves the page. Confirmed this needs a product/UX decision (auto-navigate the user vs. redesign as single-page coachmarks vs. skip off-route steps), so left undone again, as before.
- Verified `notification-preferences-card.tsx`, flagged as dead code in the 2026-09-16 log entry, was already deleted in commit `d4ee1c5` (#73) — no action needed; that log line is stale/resolved.
- Supabase security/performance advisors re-checked against `clausly-prod`: no new findings. Same three previously-reviewed/judged-safe items (`vector` extension in `public`, `delete_account` SECURITY DEFINER — verified intentional, leaked-password protection disabled — owner's dashboard setting) plus routine INFO-level unindexed-FK/unused-index notices, not worth acting on for a low-traffic app.
- `npm audit`: same 6 findings as every prior run (vitest/@vitest/mocker, esbuild dev-server-on-Windows, postcss via Next.js), all only resolvable via a Next.js 16 or Vitest 5 major bump. Tried `npm audit fix` (non-force): it re-resolved `package-lock.json` without touching the vulnerable `esbuild`/`postcss` versions at all — reverted the no-op lockfile churn rather than commit it.
- Process note: three "Daily quality run" PRs (#85, #86, #87) from 2026-09-19 through 2026-09-21 are open, green (CI + Vercel preview passing), and mergeable against `main`, but still unreviewed — the routine skipped 2026-09-19 through 2026-09-21 in this log because those runs' entries weren't appended (same gap pattern noted on 2026-09-18). Confirmed via their PR bodies that none of the three overlap each other or today's fix.

### Fixes Completed
- `src/app/api/profile/route.ts`: `DELETE` now looks up the caller's `billing_customers` row and cancels every non-canceled Stripe subscription for that customer *before* calling the `delete_account` RPC (which cascades away the only Stripe customer mapping). Best-effort: a Stripe API failure is logged and does not block the account deletion itself, matching this route's existing best-effort audit-logging pattern.

### Tests Added/Changed
- `src/app/api/profile/__tests__/route.test.ts`: four new cases — cancels an active subscription before deleting, does not re-cancel an already-canceled subscription, still deletes the account when the Stripe call throws, and skips Stripe entirely for a user with no billing-customer mapping. First three confirmed to fail against the pre-fix code (no cancellation call at all).

### Remaining Concerns
- No P0 issues found. The P1 above is fixed and tested.
- The P2 (webhook missing `invoice.payment_failed`/`subscription.updated` handling) and P3 (checkout customer-creation race) above are real but deliberately left for a future targeted pass.
- Onboarding tour steps 3–4 still don't spotlight anything without the user manually navigating there first — needs a product decision (see Issues Found), not a code fix.
- Three open, green, unmerged "Daily quality run" PRs (#85, #86, #87) are stacking up unreviewed since 2026-09-19 — recommend the owner review/merge oldest-first to keep `main` current and avoid future runs' diffs drifting further from what's actually merged.
- Same longstanding items as every prior entry: no Playwright/E2E harness, `npm audit`'s postcss/vitest findings blocked on major-version bumps, Supabase advisories judged safe/owner-action-only.

### PR/Branch
- Branch: `claude/upbeat-newton-2agm4y`
- PR: opened against `main` (see PR description for link)

## 2026-09-23

### Quality Gates
- Build: pass
- Typecheck: pass (`tsc --noEmit`)
- Lint: pass (`next lint`, no warnings)
- Unit tests: pass (609/609, 109 files, vitest — 1 new)
- E2E: none configured (still no Playwright in this repo)

### Issues Found
- **P3:** `getOrCreateStripeCustomer` (`src/lib/billing/stripe.ts`) had the race flagged-but-deferred in the 2026-09-22 entry: two concurrent `/api/billing/checkout` requests (a double-click, or two tabs) with no existing `billing_customers` row both create a Stripe customer and both try to `insert` the mapping; `user_id` is the table's primary key, so the second insert throws and that request's checkout fails with the generic "Checkout could not be started" — even though a real (now orphaned, harmless, unbilled) Stripe customer was created and the *other* request succeeded normally.
- Re-checked Supabase security/performance advisors against `clausly-prod`: no new findings (same three long-standing, previously-judged-safe items; same nine unindexed-FK/seven unused-index INFO notices, still not worth acting on).
- `npm audit`: same six findings as every prior run, all still only resolvable via a Next.js 16 or Vitest 5 major bump.
- Confirmed the four open "Daily quality run" PRs from the last four runs (#85, #86, #87, #88) are still unreviewed — see Remaining Concerns; read each one's diff to confirm today's fix doesn't overlap.
- No new P0/P1/P2 found. A targeted read of the reminders, upload, analysis, and auth routes not already covered by the four open PRs above turned up nothing else concrete.

### Fixes Completed
- `src/lib/billing/stripe.ts`: `getOrCreateStripeCustomer` now catches a `23505` (unique-violation) insert error and re-reads the row instead of throwing, returning the concurrent winner's `stripe_customer_id` so the losing request's checkout still succeeds instead of erroring out.
- `tests/helpers/supabase.ts`: `failNext()` now accepts an optional Postgres error `code` (previously always `"TEST_ERROR"`), needed to simulate a `23505` unique-violation in the regression test below without a broader mock rewrite.

### Tests Added/Changed
- `src/lib/billing/__tests__/stripe.test.ts`: new case simulates a concurrent request winning the insert (seeding the row as a side effect of the mocked `customers.create` call, then forcing the next `billing_customers` insert to fail with code `23505`) and asserts `getOrCreateStripeCustomer` resolves to the winner's customer ID instead of rejecting. Confirmed it fails against the pre-fix code (rejects with the raw Postgres error).

### Remaining Concerns
- No P0/P1 issues found.
- **Four "Daily quality run" PRs are open, green, and mergeable against current `main`, unreviewed for 1–4 days: #85 (2026-09-19), #86 (2026-09-20), #87 (2026-09-21), #88 (2026-09-22, includes a P1 billing fix — canceling Stripe subscriptions on account deletion).** This is now a five-run streak of unreviewed backlog (see the same note in the 2026-09-22 entry for #85-#87) — recommend the owner review and merge oldest-first before the queue grows further; none of the four (confirmed by reading each PR body) overlap each other or today's fix.
- The Stripe webhook (`src/app/api/billing/webhook/route.ts`) still only handles `checkout.session.completed`/`customer.subscription.deleted`, with no `invoice.payment_failed`/`customer.subscription.updated` handling — flagged again in the 2026-09-22 entry as needing a product decision (what tier/UX a `past_due` user gets, plus a `subscription_tier` check-constraint change) before it can be fixed, not something to guess at in a targeted pass.
- Onboarding tour steps 3-4 still don't spotlight anything without a product decision (see 2026-09-21/22 entries).
- Same longstanding items as every prior entry: no Playwright/E2E harness, leaked-password protection disabled (owner action), `vector` extension in `public` schema, `npm audit` findings blocked on major-version bumps.

### PR/Branch
- Branch: `claude/upbeat-newton-vg7oky`
- PR: opened against `main` (see PR description for link)

## 2026-09-24

### Quality Gates
- Build: pass
- Typecheck: pass (`tsc --noEmit`)
- Lint: pass (`next lint`, no warnings)
- Unit tests: pass (624/624, 110 files, vitest — 3 new)
- E2E: none configured (still no Playwright in this repo)

### Issues Found
- **P2:** `dispatchDueReminderEmails` (`src/lib/notifications/dispatch.ts`) only checked the master `email` preference before sending a due-reminder email; it never read the independent "Reminder emails" toggle (`notification_preferences.reminders`) exposed in Settings. A user who left "All emails" on but switched off "Reminder emails" specifically still got emailed for every due reminder by the daily dispatch cron.
- **P2:** The weekly digest's "Unsubscribe from weekly digests" link (`buildWeeklyDigestUnsubscribeUrl`) tags its URL with `type=weekly_digest`, but `GET /api/notifications/unsubscribe` and `unsubscribeUserEmail` ignored that parameter entirely and always flipped the master `email` flag off — so clicking it silently killed reminder emails too, with no indication that happened.
- **P2:** `sendWeeklyDigests` (`src/lib/notifications/weekly-digest.ts`) had no idempotency guard analogous to the reminder dispatcher's `sent_at IS NULL` check: a Vercel cron retry or a manual re-trigger of the (bearer-secret-gated) weekly-digest endpoint on the same day would re-send every eligible user's digest.
- **P2:** `/dashboard/insights`'s "Email me this" button (`page.tsx`) had no `onClick`/`href` and wasn't in a form — clicking it did nothing, with no backend endpoint for an on-demand digest send to wire it to.
- **P4:** The insights "Where your money is going" bar chart divided by `max(...monthly values)` with no zero guard; an all-zero-`monthly` document set produced an invalid `width: NaN%` inline style.
- Re-confirmed still-open items from prior runs, no change: onboarding tour steps 3–4 don't spotlight anything cross-page (needs a product decision); Stripe webhook still has no `invoice.payment_failed`/`subscription.updated` handling (needs a product decision on past-due tier/UX); Supabase security/performance advisors show the same three long-standing, judged-safe findings plus routine INFO-level index notices; `npm audit`'s six findings are unchanged, still blocked on a Next.js 16 / Vitest 5 major bump.
- Explore pass over notifications (dispatch/weekly-digest/webhook/unsubscribe), admin cron routes, contract compare, document shares, and mobile dialog widths otherwise checked out clean: admin routes correctly require the bearer secret, share creation/revocation/token validation is correctly ownership-scoped and rejects revoked/expired tokens, compare handles empty/identical documents and zero-vector embeddings without crashing, and no new mobile-overflow dialogs were found (the export-button fix from a prior run is still in place).
- No open PRs from prior daily runs were found — #85 through #89 have all since been merged into `main`, so there is no review backlog to flag this time.

### Fixes Completed
- `src/lib/notifications/dispatch.ts`: reminder dispatch now skips a user if either the master `email` preference or the specific `reminders` preference is off (renamed `emailDisabled` → `reminderEmailDisabled` to reflect the added check); `unsubscribeUserEmail` now branches on an optional `type` parameter, only clearing `weekly_digest` when the link was typed `weekly_digest` instead of always clearing the master `email` flag.
- `src/app/api/notifications/unsubscribe/route.ts`: reads and forwards the `type` query parameter.
- `src/lib/notifications/weekly-digest.ts`: `sendWeeklyDigests` now fetches `weekly_digest_sent_at` and skips a user (as a no-op, not counted as processed/skipped/sent/failed) whose digest was already sent within the last 3 days, preventing a cron retry or manual re-trigger from double-sending.
- `src/app/dashboard/insights/page.tsx`: removed the dead "Email me this" button (no backend on-demand-send endpoint exists to wire it to, and adding one is a new feature, not a same-day fix) and guarded the spend-breakdown bar's percentage against a zero max.

### Tests Added/Changed
- `src/lib/notifications/__tests__/notifications.test.ts`: new case asserts a due reminder is *not* sent when `reminders: false` even with `email: true`; new case asserts a `type=weekly_digest` unsubscribe only flips `weekly_digest`, leaving `email`/`reminders` untouched. Both confirmed to fail against the pre-fix code.
- `src/lib/notifications/__tests__/weekly-digest.test.ts`: new case seeds `weekly_digest_sent_at` one day before `now` and asserts `sendWeeklyDigests` sends nothing and writes no audit row. Confirmed it fails against the pre-fix code (would have re-sent).

### Remaining Concerns
- No P0/P1 issues found.
- Onboarding tour steps 3–4 and the Stripe webhook's missing `past_due` handling remain open, both needing a product decision rather than a same-day code fix (see prior entries for details).
- Same longstanding items as every prior entry: no Playwright/E2E harness, leaked-password protection disabled (owner action), `vector` extension in `public` schema, `npm audit` findings blocked on major-version bumps.

### PR/Branch
- Branch: `claude/upbeat-newton-jlxb3q`
- PR: opened against `main` (see PR description for link)

## 2026-09-25

### Quality Gates
- Build: pass
- Typecheck: pass (`tsc --noEmit`)
- Lint: pass (`next lint`, no warnings)
- Unit tests: pass (627/627, 110 files, vitest — 4 new)
- E2E: none configured (still no Playwright in this repo)

### Issues Found
- **P2 (reliability/hardening):** `useReminders` (`src/lib/hooks/use-reminders.ts`) had no unmount guard. `refetch`/`approve`/`update`/`dismiss` all call React state setters after an `await fetch(...)` with no check that the component is still mounted. PR #90 (open, from the 2026-09-24 run) root-caused an intermittent CI failure to this pattern (a pending `useReminders` fetch in a torn-down test resolving into a `ReferenceError: window is not defined`) and proposed a mount-guard patch without applying it. Could not deterministically reproduce the specific jsdom-teardown crash locally (consistent with the prior run's own finding that it only reproduced once on the GitHub Actions runner, not in 6 local attempts) — the value of the fix here is the general hardening (no unnecessary state updates after unmount), not a proven fix for that exact flake.
- **P3 (dead links):** `hrefForEvent` in `activity-timeline.tsx` only excluded the `document.deleted` action from linking to `/dashboard/documents/{id}`. `document_export` and `document_share` events for a document that was later deleted still rendered a "View resource" link to that now-gone document's detail page, which 404s. Same class of bug the 2026-09-21 run fixed for `document.deleted` specifically, just not generalized to sibling events on the same document.
- Explore-agent audit of contract compare, shareable links, export, other settings controls, and mobile dialogs (compare picker, delete confirmation) found nothing else — see Remaining Concerns for the one finding that duplicates already-open work.
- Re-confirmed via GitHub: PR #90 (2026-09-24, reminder/digest email preferences + dead insights button) is open, mergeable, with one flaky CI run already investigated and explained in its own PR comments.

### Fixes Completed
- `src/lib/hooks/use-reminders.ts`: added a `mountedRef` guard checked before every `setReminders`/`setError`/`setIsLoading`/`setPendingIds` call that follows an `await`, in `refetch`, `approve`, `update`, `dismiss`, and the shared `withPending` wrapper.
- `src/lib/audit/document-links.ts` (new): resolves which documents referenced by a page of audit events (via `resource_id` for `document`/`document_export`, or `metadata.documentId` for `document_share`) still exist, scoped to the caller's own `user_id`. Wired into both the initial SSR load (`settings/activity/page.tsx`) and the paginated `GET /api/audit` route; `activity-timeline.tsx`'s `hrefForEvent` now drops the link when the referenced document is gone.

### Tests Added/Changed
- `src/lib/hooks/__tests__/use-reminders.test.ts`: two new cases assert `refetch()`/`approve()` resolve without throwing when their fetch resolves after the hook has unmounted.
- `src/components/dashboard/audit/activity-timeline.test.tsx`: new cases for `document_export`/`document_share` events with `documentExists: false` (no link rendered) and `documentExists: true` (link still rendered).
- `src/app/dashboard/settings/activity/__tests__/page.test.tsx`: new end-to-end cases seeding an export event against a deleted vs. still-existing document, confirmed to fail against the pre-fix page (rendered a 404-bound link).

### Remaining Concerns
- No P0/P1 issues found.
- **The "Reminder emails" notification toggle has no effect on delivery** (`dispatch.ts`'s `emailDisabled` only checks the master `email` preference, never `reminders`) — re-confirmed present on `main` by today's explore-agent audit, but already fixed on open PR #90 (renamed to `reminderEmailDisabled`, checks both flags). Not re-implemented here to avoid a duplicate/conflicting diff; recommend merging #90.
- The exact CI flake PR #90 documented (intermittent `window is not defined` in `insights/page.test.tsx`) could not be reproduced locally even before today's fix — if it recurs after this hardening lands, the root cause is likely elsewhere (test-environment teardown timing), not `use-reminders.ts` itself.
- Onboarding tour steps 3–4 and the Stripe webhook's missing `past_due` handling remain open from prior runs, both needing a product decision.
- Same longstanding items as every prior entry: no Playwright/E2E harness, leaked-password protection disabled (owner action), `vector` extension in `public` schema, `npm audit` findings blocked on major-version bumps.

### PR/Branch
- Branch: `claude/upbeat-newton-gnhtdd`
- PR: opened against `main` (see PR description for link)

## 2026-09-26

### Quality Gates
- Build: pass
- Typecheck: pass (`tsc --noEmit`)
- Lint: pass (`next lint`, no warnings)
- Unit tests: pass (624/624, 110 files, vitest — 3 new)
- E2E: none configured (still no Playwright in this repo)

### Issues Found
- **P2:** `canUploadDocument`/`countUserDocuments` (`src/lib/billing/plan.ts`) swallowed any error from the document-count query and returned `0`, so a transient DB error made the free-plan 5-document cap (`src/app/api/upload/route.ts`) fail *open* — a user could upload past their limit for as long as the count query kept erroring, with no log or signal that the gate was bypassed.
- **P3:** `ActivityTimeline`'s infinite-scroll `loadMore()` (`src/components/dashboard/audit/activity-timeline.tsx`), triggered by an `IntersectionObserver` as well as a button, had no mounted-guard around the `setEvents`/`setStatus`/`setMessage` calls after its `await fetch(...)`. Same bug class as the `use-reminders.ts` unmount crash already found and fixed on open PR #91 (not re-fixed here) — confirmed via an Explore-agent sweep of every other `useEffect`+fetch+setState site in `src/` that this was the only other genuinely unmounted-while-in-flight instance; `clause-library.tsx`'s equivalent loader already has a staleness guard (just not an unmount one, lower priority) and `rename-title.tsx`'s is a direct user action with a narrow window, not a mount-triggered effect.
- **P4:** `PATCH /api/reminders/[id]` parsed the request body with `request.json()` and no `.catch`, unlike every sibling reminder/document/share route, which all use `.catch(() => ({}))`/`.catch(() => null)`. A malformed body threw an uncaught `SyntaxError`, surfacing as a raw framework 500 instead of the app's normal `{error, issues}` 400. Not reachable from the current UI (always sends valid JSON).
- **P4:** `getDocumentDetail`'s PDF signed URL (`src/lib/db/documents.ts`) expired after 10 minutes, while `PDFViewer` streams pages from that same URL on demand as the user scrolls/reads, with no periodic refresh. A contract read past the 10-minute mark could fail to render later pages ("Couldn't render this page") and silently break the Download link, recoverable only by a full page reload.
- Two Explore-agent audits (hooks/unmount-safety across `src/`; reminders + document-analysis workflow correctness) turned up nothing else new. Confirmed several near-misses are already known and already fixed on the two open, unmerged "Daily quality run" PRs (#90: reminder/digest email-preference gating, dead insights button; #91: `use-reminders.ts` unmount guard, stale activity-log links for deleted documents) and were intentionally not re-implemented here.
- **Documented, not fixed today (needs a product/infra decision, not a same-day patch):** the reminder edit modal's "Time" field (`reminder_time`) is persisted but never read by `dispatchDueReminderEmails` (`src/lib/notifications/dispatch.ts`), which only filters by `fire_on` date; the dispatch cron itself only runs once daily (`vercel.json`, 14:00 UTC). A reminder set for a specific time can go out up to ~24h later than the UI implies, with no indication the time picker has no effect on delivery timing. Fixing this properly needs either a more frequent cron (Vercel plan/cost tradeoff) or a documented product decision to make the time field cosmetic.
- **Documented, not fixed today:** `canUploadDocument`'s document-count check (see P2 above) is also a check-then-act TOCTOU race — two concurrent uploads at 4/5 documents can both read `current=4` and both succeed, bypassing the free-plan cap by one document. The fail-open bug is fixed; fully closing the race would need a DB-level constraint/trigger (similar in spirit to the `getOrCreateStripeCustomer` unique-violation fix from 2026-09-23), which is a larger, migration-touching change deferred to a dedicated pass.
- Confirmed via the two open PRs' own comment threads that PR #90's CI failure (an intermittent `use-reminders.ts` "window is not defined" crash under the GitHub Actions runner) is a real, already-root-caused bug, already fixed on PR #91 — not a new finding, no action needed here.
- Supabase security/performance advisors re-checked against `clausly-prod`: no new findings (same three longstanding, previously-judged-safe items; same nine unindexed-FK/seven unused-index INFO notices). `npm audit`: same six findings as every prior run; tried `npm audit fix` again, it only re-resolved the lockfile without touching the vulnerable packages, so the no-op churn was reverted rather than committed (all still blocked on a Next.js 16 / Vitest 5 major bump).

### Fixes Completed
- `src/lib/billing/plan.ts`: `countUserDocuments` now reports its error state instead of coercing it to `0`; `canUploadDocument` fails closed (`allowed: false`, `current` reported as the plan limit) when the count query errors, instead of silently lifting the document cap.
- `src/components/dashboard/audit/activity-timeline.tsx`: added a `mountedRef` guard, checked before `loadMore()` touches state after its `await fetch(...)`.
- `src/app/api/reminders/[id]/route.ts`: `PATCH` now parses the body with `.catch(() => ({}))`, matching every sibling route, so a malformed body returns the normal 400 instead of an unhandled 500.
- `src/lib/db/documents.ts`: bumped the document-preview signed URL's TTL from 10 to 60 minutes to cover a normal contract-reading session.
- `src/lib/hooks/use-reminders.ts`: ported the same `mountedRef` guard as PR #91 into this branch to clear a pre-existing (unrelated) flaky CI failure, so this PR's own CI run went green without waiting on #91 to merge first.

### Tests Added/Changed
- `src/lib/billing/__tests__/plan.test.ts`: new case forces the document-count query to error and asserts `canUploadDocument` returns `allowed: false` (current code returns `true` without the fix). Confirmed failing pre-fix.
- `src/app/api/reminders/[id]/__tests__/route.test.ts`: new case sends a non-JSON body to `PATCH` and asserts a clean 400. Confirmed it throws an uncaught `SyntaxError` pre-fix.
- `src/components/dashboard/audit/activity-timeline.test.tsx`: new case unmounts `ActivityTimeline` while a `loadMore()` fetch is in flight, then resolves it. This exercises the exact guarded code path but, like the `use-reminders.ts` guard on PR #91, does not reproduce the underlying jsdom-teardown crash in a single-test run (React 18 no-ops a state update on an unmounted tree without throwing) — it's defensive hardening consistent with every other fetch site in this codebase, not a proven regression catch for that specific crash class.
- `src/lib/hooks/__tests__/use-reminders.test.ts`: ported the same two unmount-guard regression tests as PR #91.

### Remaining Concerns
- No P0/P1 issues found; the P2 above is fixed and tested. The related TOCTOU race (see Issues Found) is real but deferred pending a DB-level fix.
- Reminder "Time" field has no effect on delivery timing (see Issues Found) — needs a product/infra decision on cron cadence, not a code-only fix.
- Onboarding tour steps 3–4 and the Stripe webhook's missing `past_due`/`invoice.payment_failed` handling remain open from prior runs, both still needing a product decision.
- Same longstanding items as every prior entry: no Playwright/E2E harness, leaked-password protection disabled (owner action), `vector` extension in `public` schema, `npm audit` findings blocked on major-version bumps.

### PR/Branch
- Branch: `claude/upbeat-newton-xt1gf6`
- PR: opened against `main` (see PR description for link)

## 2026-09-27

### Quality Gates
- Build: pass
- Typecheck: pass (`tsc --noEmit`)
- Lint: pass (`next lint`, no warnings)
- Unit tests: pass (637/637, 110 files, vitest — 4 new)
- E2E: none configured (still no Playwright in this repo)

### Issues Found
- **P2:** Dashboard home's "Fresh summaries" rail (`src/app/dashboard/page.tsx`) filtered on `d.risk === "Needs Review"` alone, which is also the fallback UI value for a document whose `risk_level` is still `null` (pending/analyzing/failed). A document still processing — or one whose analysis failed — appeared in a list captioned "Clausly just finished reading these," reintroducing exactly the null-risk-fallback footgun `DocumentCard`'s `DocumentStatusMarker` already has an explicit guard/comment against; that guard just wasn't reused here.
- **P2:** A failed Google OAuth callback (`src/app/auth/callback/route.ts`) redirects to `/login?error=oauth_callback_failed`, but nothing on the login page ever read the `error` query param — the user landed on a plain, unexplained login page with no indication sign-in was attempted or why it failed.
- **P2:** The dashboard home's "Pro insight teaser" card showed hardcoded, non-user-specific numbers ("You're paying $2,054/month... Two auto-renew... Three have notice windows") on every account, regardless of the viewer's actual portfolio. The sibling `/dashboard/insights` page computes the same kind of sentence from real data, so a user with e.g. one $20/month document saw a directly contradicting number on the very next click through "See full breakdown."
- Explore-agent audit of document deletion (ownership checks, cascade cleanup via FKs), middleware/session/redirect safety (`safeNextPath` applied consistently), reset-password flow, settings (profile/notifications/billing — no secrets in client code), and mobile dialogs/dropdowns at 375px found nothing else; all checked out clean.
- Re-confirmed via Supabase advisors and `npm audit`: same three longstanding security findings (all previously judged safe — `delete_account` SECURITY DEFINER correctly scopes to `auth.uid() = target_user_id`, re-verified today by reading its definition), same INFO-level index notices, same six `npm audit` findings blocked on Next.js 16/Vitest 5 major bumps.
- No open "Daily quality run" PRs found — #92 (2026-09-26) has been merged, no review backlog to flag.

### Fixes Completed
- `src/app/dashboard/page.tsx`: `needsReview` now additionally requires `d.status === "ready"`, so only documents with a genuine `needs_review` risk verdict appear in "Fresh summaries" — not ones still processing or that failed analysis.
- `src/app/(auth)/login/page.tsx` + `src/components/auth/auth-card.tsx`: the login page now reads the `error` search param and passes a friendly message into `AuthCard` as an `initialError`, shown in the card's existing error banner instead of silently discarding it.
- `src/app/dashboard/page.tsx`: `ProInsightTeaser` now takes `documents`/`reminders` and computes real monthly spend, auto-renewal, and notice-window counts (same logic as `/dashboard/insights`) instead of showing hardcoded placeholder figures.

### Tests Added/Changed
- `src/app/dashboard/__tests__/page.test.tsx`: new cases assert a still-analyzing document is excluded from "Fresh summaries" (while a genuinely `needs_review`-verdict ready document is included), and that the Pro insight teaser renders a document's real monthly spend instead of the old hardcoded `$2,054` figure. All confirmed to fail against the pre-fix code.
- `src/components/auth/__tests__/auth-card.test.tsx`: new case asserts `AuthCard` renders an `initialError` passed in from a failed OAuth callback redirect.

### Remaining Concerns
- No P0/P1 issues found; all three P2s above are fixed and tested.
- Onboarding tour steps 3–4, the Stripe webhook's missing `past_due`/`invoice.payment_failed` handling, the reminder "Time" field having no effect on delivery timing, and the `canUploadDocument` TOCTOU race remain open from prior runs, each needing a product/infra decision or a larger migration-touching change rather than a same-day fix.
- Same longstanding items as every prior entry: no Playwright/E2E harness (CI also doesn't run `next build`, only lint/typecheck/test), leaked-password protection disabled (owner action), `vector` extension in `public` schema, `npm audit` findings blocked on major-version bumps.

### PR/Branch
- Branch: `claude/upbeat-newton-9bt78t`
- PR: opened against `main` (see PR description for link)

## 2026-09-28

### Quality Gates
- Build: pass
- Typecheck: pass (`tsc --noEmit`)
- Lint: pass (`next lint`, no warnings)
- Unit tests: pass (640/640, 111 files, vitest — 7 new)
- E2E: none configured (still no Playwright in this repo)

### Issues Found
- **P1:** The document detail page's Dates tab (`DatesPanel` in `src/components/dashboard/document-view.tsx`) rendered literal hardcoded day counts — `-90` for Effective, `27` for Notice deadline, `86` for Ends — instead of computing them from the document's actual dates. Every single document, regardless of its real effective/notice/end dates, showed the same fake "90d ago" / "27d" / "86d" badges. This directly undermines the product's core "track your contract deadlines" value proposition. Root cause: `ContractDoc` (`src/lib/mock-data.ts`) only carried pre-formatted display strings ("Sep 1, 2025") for these fields, never the raw date, so the component had nothing to compute from and someone had stubbed literal placeholder numbers instead.
- **P2:** `getQaUsage`/`getExportUsage` (`src/lib/billing/qa-rate-limit.ts`, `src/lib/exports/limits.ts`) failed open on a DB count-query error, reporting the full remaining quota (`allowed: true`) instead of denying — the exact fail-open bug class the 2026-09-26 run fixed in `canUploadDocument`, just never ported to these two sibling gates. A transient `usage_metrics`/`document_exports` query error silently bypassed the daily Ask Clausly question limit, the Compare rate limit (gated by the same `canAskQuestion`), and the free-plan 30-day export limit, with no log line marking the bypass.
- **P2:** Settings' "Delete account" confirmation (`src/app/dashboard/settings/page.tsx`) — arguably the single highest-stakes confirmation in the app — was the one modal in the codebase missing standard dialog semantics: no `role="dialog"`/`aria-modal`/`aria-labelledby`, no initial focus, no Tab focus trap, unlike every other modal (`delete-document-button.tsx`, `upload-modal.tsx`, `share-dialog.tsx`, `reminder-edit-modal.tsx`, `command-palette.tsx`). A screen-reader user got no dialog announcement; a keyboard user could Tab out into the (visually obscured) page behind it.
- **P2:** `AskPanel`'s conversation switcher (`document-view.tsx`) — the "+ New chat" button and conversation pills — stayed clickable while a question was still streaming. Switching mid-stream reset `messages`/`result` for the newly selected (empty) conversation, but the old stream's reader loop kept running and its `setResult` calls kept overwriting state unconditionally, so the previous conversation's still-arriving answer rendered under the new, unrelated, supposedly-empty conversation.
- Two Explore-agent audits (document analysis/export/Ask/Compare; dashboard/settings/reminders/mobile/a11y) covering areas not touched by open PR #93 turned up nothing else concrete. One additional finding — Ask's on-demand chunk-reindex recovery (`src/lib/ai/embeddings/index.ts`) unconditionally uses the PDF text extractor regardless of the document's actual file type, so DOCX/TXT/image documents that land in that recovery path fail it (a manual re-analyze works fine as a workaround since that path does branch on mime type) — is real but deferred; fixing it needs the `ask` route to select and thread `mime_type` through, which is a slightly larger change than today's pass scope.
- Confirmed via GitHub: PR #93 (2026-09-27, dashboard "Fresh summaries" leak, unsurfaced OAuth callback error, hardcoded Pro-insight numbers) is open, green, and unreviewed — none of today's fixes overlap it (confirmed by reading its diff first).
- Re-checked Supabase security/performance advisors against `clausly-prod` and `npm audit`: identical to every prior run (same three long-standing, previously-judged-safe security findings; same 9 unindexed-FK/7 unused-index INFO notices; same 6 `npm audit` findings, all blocked on a Next.js 16/Vitest 5 major bump).

### Fixes Completed
- `src/lib/mock-data.ts` + `src/lib/db/adapters.ts`: added raw ISO date fields (`effectiveDate`, `endsDate`, `noticeByDate`) to `ContractDoc` alongside the existing formatted display strings, populated from `documents.effective_date`/`end_date` (and the computed notice date) for real documents, and from matching literal ISO dates for the seven static demo documents.
- `src/components/dashboard/document-view.tsx`: `DatesPanel` now computes each row's day count via `daysUntil()` (`src/lib/utils.ts`) from the document's real date instead of a hardcoded constant, and shows a dash instead of a fabricated number when a date is genuinely unknown (`DatesPanel` is now exported for direct testing, matching the existing `AskPanel` export).
- `src/lib/billing/qa-rate-limit.ts`, `src/lib/exports/limits.ts`: both now fail closed (quota reported as exhausted) instead of open when their usage-count query errors, mirroring the `canUploadDocument` fix from 2026-09-26.
- `src/app/dashboard/settings/page.tsx`: the delete-account confirmation now has `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, moves focus into itself on open, and traps Tab focus inside itself while open — porting the same pattern already used by `upload-modal.tsx`/`share-dialog.tsx`.
- `src/components/dashboard/document-view.tsx`: `AskPanel`'s "+ New chat" button and conversation-select pills are now disabled (and their handlers no-op) while a question is still streaming, preventing the stale-answer race described above.

### Tests Added/Changed
- `src/components/dashboard/__tests__/document-view-dates.test.tsx` (new): asserts `DatesPanel` renders day counts computed from a fixture document's real dates (not the old hardcoded -90/27/86) and shows a dash rather than a number when a date is missing. Confirmed both fail against the pre-fix hardcoded component.
- `src/lib/billing/__tests__/qa-rate-limit.test.ts`, `src/lib/exports/__tests__/limits.test.ts`: new cases force the usage-count query to error and assert `canAskQuestion`/`canExport` return `allowed: false` with the quota reported as fully used. Confirmed failing pre-fix.
- `src/app/dashboard/settings/__tests__/page.test.tsx`: new cases assert the delete-account dialog exposes `role="dialog"`/`aria-modal`, receives initial focus, and traps Tab focus between its first and last focusable elements.
- `src/components/dashboard/__tests__/ask-panel-suggestions.test.tsx`: new case holds the `/ask` fetch pending and asserts the "+ New chat" button and a conversation pill are disabled while it's in flight, then re-enabled once it resolves.

### Remaining Concerns
- No P0 issues found; the P1 above is fixed and tested. All three P2s are fixed and tested.
- Ask Clausly's on-demand chunk-reindex recovery is PDF-only (see Issues Found) — has a working manual-re-analyze workaround, deferred to a pass that threads `mime_type` through `src/app/api/documents/[id]/ask/route.ts` and `reindexDocumentChunksFromStorage`.
- **PR #93 (2026-09-27) is still open and unreviewed, joined today by this run's own PR** — recommend the owner review and merge oldest-first.
- Onboarding tour steps 3–4, the Stripe webhook's missing `past_due`/`invoice.payment_failed` handling, the reminder "Time" field having no effect on delivery timing, and the `canUploadDocument` TOCTOU race remain open from prior runs, each needing a product/infra decision or a larger migration-touching change.
- Same longstanding items as every prior entry: no Playwright/E2E harness, leaked-password protection disabled (owner action), `vector` extension in `public` schema, `npm audit` findings blocked on major-version bumps.

### PR/Branch
- Branch: `claude/upbeat-newton-npu8tp`
- PR: opened against `main` (see PR description for link)

## 2026-10-02

### Quality Gates
- Build: pass
- Typecheck: pass
- Lint: pass
- Unit tests: pass (633/633, 110 files) — 1 failure before fix
- E2E: none configured (no Playwright in this repo)

### Issues Found
- **P3 (test-only):** `seedReminder` in `tests/helpers/supabase.ts` defaulted `fire_on` to the hardcoded `2026-10-01`. Once that date passed, the route's `REMINDER_PAST` guard returned 409 and "approves suggested reminders and is idempotent…" failed on main. Production code was correct; the fixture had aged out.
- PRs #93 and #94 (earlier daily runs) are still open and unreviewed; main is unchanged since #92.

### Fixes Completed
- Test seed `fire_on` is now relative (today + 30 days), so it cannot expire again.

### Tests Added/Changed
- `tests/helpers/supabase.ts` only.

### Remaining Concerns
- Same longstanding items as prior entries (no E2E harness, reminder Time field vs daily cron, upload-cap TOCTOU, onboarding steps 3–4, Stripe `past_due`, npm audit blocked on major bumps).
- Supabase advisors and browser flows not re-exercised this run.

### PR/Branch
- Branch: `claude/upbeat-newton-w9ei4h`

## 2026-10-05 (mobile track M1)

### Quality Gates
- Build: pass · Typecheck: pass · Lint: pass · Unit tests: pass (651/651) · E2E: none configured

### Fixes Completed
- `src/lib/supabase/server.ts`: `createClient()` now authenticates by `Authorization: Bearer <access_token>` when present (cookies otherwise, unchanged), so a native client can call every existing API route. Queries carry the user's JWT, so RLS applies as on web. An invalid bearer token never falls back to cookies. No service-role key on either path. See ADR-0003.

### Tests Added/Changed
- `src/lib/supabase/__tests__/server.test.ts` (new, 7 cases): cookie path unchanged, non-Bearer header ignored, bearer client built with anon key + no stored session, bare `getUser()` validates the caller's token, invalid token doesn't fall back to cookies, service-role key never used, missing env still throws.

### Remaining Concerns
- Not yet verified end-to-end against live Supabase with a real user JWT (cross-user denial per table) — scheduled for the M7 security track before any release.

## 2026-11-07

### Quality Gates
- Build: pass · Typecheck: pass · Lint: pass · Unit tests: pass (657/657, 113 files) · E2E: none configured

### Issues Found
- **P1 (security, dependency):** `npm audit --omit=dev` reported 1 critical + 4 high. Next.js advisories (SSG/ISR cache poisoning, image-optimization SVG RCE, Server Actions DoS), `sharp`, `zod` (memory exhaustion on oversized collections), `source-map-js`. All fixable within the existing semver ranges.
- Remaining after fix: `postcss` (bundled inside `next`) — only fixable by upgrading to Next 16 (breaking); not done.

### Fixes Completed
- `npm audit fix` (lockfile only, `package.json` unchanged): next → 15.5.29, sharp → 0.35.5, zod → 4.6.7, source-map-js bumped. Audit now 2 findings (postcss/next, build-time only).

### Tests Added/Changed
- None (lockfile change; full suite and production build re-run green).

### Remaining Concerns
- Next 16 upgrade needed to clear the bundled postcss advisory — owner decision.
- No E2E harness; browser flows and Supabase advisors not exercised this run (no test credentials/staging in this session).
- Branch `claude/web-stabilization` does not exist; work is on the session branch below.

### PR/Branch
- Branch: `claude/upbeat-newton-mrkp6i`

## 2026-11-11

### Quality Gates
- Build: pass · Typecheck: pass · Lint: pass · Unit tests: pass (659/659, 114 files) · E2E: none configured (no Playwright suite; ad-hoc Playwright probe of `/`, `/login`, `/signup` at 375px and 1280px against a local production build)

### Issues Found
- **P3:** The logo refresh (merged 2026-10-07) gave every in-app mark the same gradient ids (`clm-ring`/`clm-page`). Pages render two marks (auth pages: desktop panel + mobile header; dashboard: desktop sidebar + mobile drawer), and `url(#clm-ring)` resolves to the first one. When that copy is `display:none` (any viewport below `lg`), Chrome paints the visible ring with no stroke — the C-ring disappeared from the logo on mobile sign-in/sign-up and in the mobile dashboard drawer. Reproduced at 375px on `/login`.
- **P3 (a11y/HTML validity):** `AuthShell`'s mobile header wrapped `<Logo />` (already a link to `/`) in another `<Link>`, producing a nested `<a><a>` on every auth page.
- Checked with no defect found: tour-video dialog opens, closes via Esc and via the close button, and unmounts the `<video>` on close; no horizontal overflow at 375px on `/`, `/login`, `/signup`; no duplicate DOM ids on those pages after the fix.

### Fixes Completed
- `src/components/brand/logo.tsx`: `Logomark` derives a per-instance gradient id prefix from `React.useId()` and passes it to `MarkSvg`/`AnimatedMark`. `MarkSvg` itself is unchanged (it stays hook-free for ImageResponse).
- `src/components/auth/auth-shell.tsx`: removed the redundant wrapper link; `<Logo />` already links home with the same accessible name.

### Tests Added/Changed
- `src/components/brand/__tests__/logo.test.tsx`: new case renders a hidden `Logo`, a visible `Logo` and both motion variants, then asserts gradient ids are unique and each ring references a gradient inside its own `<svg>`. Failed before the fix.
- `src/components/auth/__tests__/auth-shell.test.tsx` (new): asserts no nested links. Failed before the fix.

### Remaining Concerns
- PR #101 (npm audit lockfile fixes, opened 2026-11-07) is still open and awaiting review.
- Main has had no commits since 2026-10-07; the last logged run was 2026-10-05, so there is a gap of about a month in daily runs.
- Signed-in flows (upload → analysis → reminders) were not exercised in a browser: this environment has no test Supabase project or credentials. They are covered only by unit/route tests. A Playwright smoke test (PROGRESS S06) is still blocked on the owner providing a test account/env.
- Same longstanding items as earlier entries: reminder Time field vs daily cron, upload-cap TOCTOU, onboarding steps 3–4, Stripe `past_due`, leaked-password protection disabled.

### PR/Branch
- Branch: `claude/upbeat-newton-tkokc5`

## 2026-11-12

### Quality Gates
- Build: pass · Typecheck: pass · Lint: pass · Unit tests: pass (658/658, 113 files; 1 new) · E2E: none configured (no Playwright suite)

### Issues Found
- **P2:** Ask Clausly's chunk-reindex recovery (`reindexDocumentChunksFromStorage`, `src/lib/ai/embeddings/index.ts`) always ran the PDF extractor, whatever the document's type. A ready pasted-text, DOCX, or image document with an empty chunk index (failed embedding pass, or predates indexing) failed recovery, so Ask returned `DOC_NOT_INDEXED` until the user manually re-analyzed. Deferred since 2026-09-28; reproduced today with a route test.
- Open PRs #101 (npm audit lockfile, 2026-11-07) and #102 (logo ring on mobile, 2026-11-11) are still unreviewed. Main unchanged since 2026-10-07. Today's change does not overlap either.

### Fixes Completed
- New `src/lib/ai/document-text.ts`: `extractStoredDocumentText` (moved unchanged from `run-analysis.ts`) picks the extractor by mime type / file name. Analysis and reindex recovery now share it.
- `reindexDocumentChunksFromStorage` takes `file_name`/`mime_type` and uses the shared extractor (still dynamically imported). The Ask route selects and passes both columns.

### Tests Added/Changed
- `src/app/api/documents/[id]/ask/__tests__/route.test.ts`: a ready pasted-text document with no chunks is reindexed from its stored text, the PDF extractor is not called, and Ask answers 200. Failed before the fix. Existing analysis tests (text/DOCX/image routing) cover the moved function.

### Remaining Concerns
- No P0/P1 found. Signed-in browser flows still not exercised (no test Supabase account/env in this environment); covered by route/unit tests only.
- Same longstanding items: no E2E harness, reminder Time field vs daily cron, upload-cap TOCTOU, onboarding steps 3–4, Stripe `past_due`, leaked-password protection disabled, npm audit (PR #101).
- The routine asks for a long-lived `claude/web-stabilization` branch; this environment only permits pushing to its per-session branch, so each run still produces its own PR.

### PR/Branch
- Branch: `claude/upbeat-newton-zfn34k`

## 2026-11-14

### Quality Gates
- Build: pass · Typecheck: pass · Lint: pass · Unit tests: pass (657/657, 113 files) · E2E: none configured (no Playwright suite)

### Issues Found
- **P3 (test-only, would turn CI red):** "/api/reminders/[id] > patches approved reminders" PATCHed an approved reminder to the literal `fire_on: "2026-11-15"`. The route's `REMINDER_PAST` guard rejects past dates for approved reminders, so from 2026-11-16 UTC the test returns 409 and fails on `main` and every open PR. Reproduced by running the suite with the clock faked to 2026-11-16 and 2027-01-15; this was the only date-dependent failure (3 other failures came from the global fake clock clashing with tests' own timers, not from fixture dates). Same bug class as 2026-10-02. Production code is correct.
- Reviewed with no defect found: reminder PATCH/approve/DELETE ownership and lifecycle guards, share create/revoke/public-token routes (owner checks, revoked/expired handling, 256-bit tokens), auth callback `next` sanitization, document DELETE ownership + storage-path check.
- Supabase security advisors (`clausly-prod`, read-only): unchanged — `vector` in `public`, `delete_account` SECURITY DEFINER (checks `auth.uid() = target_user_id`), leaked-password protection disabled.

### Fixes Completed
- The test now uses a date 45 days from now.

### Tests Added/Changed
- `src/app/api/reminders/[id]/__tests__/route.test.ts` only.

### Remaining Concerns
- Open PRs #101 (npm audit lockfile), #102 (logo ring on mobile), #103 (Ask reindex by file type) are still unreviewed; `main` unchanged since 2026-10-07. Today's change does not overlap them. Until this merges, CI on any PR will fail from 2026-11-16.
- Signed-in browser flows still not exercised (no test Supabase account/env here). Same longstanding items: reminder Time field vs daily cron, upload-cap TOCTOU, onboarding steps 3–4, Stripe `past_due`, leaked-password protection.
- Minor (P4, not changed): document DELETE returns 404 instead of 500 for a non-PGRST116 read error.

### PR/Branch
- Branch: `claude/upbeat-newton-2dos3e`

## 2026-11-15

### Quality Gates
- Build: pass · Typecheck: pass · Lint: pass · Unit tests: pass (660/660, 114 files) · E2E: none configured (no Playwright suite)
- Also ran the full suite with the process clock shifted to 2026-11-16 and 2027-03-01: pass (confirmed the shift is effective — `main`'s reminder PATCH test fails under it).

### Issues Found
- **P2 (CI would go red):** `main` is unchanged since 2026-10-07 and four daily-run PRs (#101–#104) are still open. From 2026-11-16 the `main` suite fails ("patches approved reminders", fixed in #104).
- **P3 (test-only, from #102):** the new logo gradient-id test mounts framer-motion marks without unmounting them (this repo has no global testing-library cleanup). React keeps scheduling work after jsdom tears down and throws `window is not defined`, so `npm test` exits 1 even though all 660 tests pass. Fails every run with #102 applied, never on `main`.
- Upload route re-reviewed (size cap, magic-byte sniffing, storage path built from server UUIDs, rollback on insert failure): no defect.

### Fixes Completed
- Consolidated #101 (npm audit lockfile), #102 (logo ring on mobile), #103 (Ask reindex by file type), #104 (relative reminder test date) into this branch so they can be reviewed and merged as one candidate. Log conflicts were resolved by keeping every entry in date order.
- `src/components/brand/__tests__/logo.test.tsx`: `afterEach(cleanup)`.

### Tests Added/Changed
- `logo.test.tsx` only (3/3 clean runs after the fix, 3/3 failing before).

### Remaining Concerns
- Signed-in browser flows still not exercised (no test Supabase account here). Same longstanding items: reminder Time field vs daily cron, upload-cap TOCTOU, onboarding steps 3–4, Stripe `past_due`, leaked-password protection, document DELETE 404-vs-500 (P4).
- Minor (P4, not changed): a real PDF uploaded with a `.txt` name is stored as `application/pdf`, but text extraction checks the `.txt` name first and reads it as text.

### PR/Branch
- Branch: `claude/upbeat-newton-x20n2q` (supersedes #101–#104)

## 2026-11-16

### Quality Gates
- `main`: Build pass · Typecheck pass · Lint pass · **Unit tests FAIL (656/657)** — "patches approved reminders" aged out today, exactly as predicted in #104. CI on `main` will be red on its next run.
- This branch (on top of #105): Build pass · Typecheck pass · Lint pass · Unit tests pass (661/661, 114 files) · E2E: none configured

### Issues Found
- **P2 (CI red):** `main` test suite fails from today. Fixed in #104 / #105, both still unmerged; `main` unchanged since 2026-10-07.
- **P4:** `DELETE /api/documents/[id]` returned 404 "not found" when the ownership lookup failed for a non-not-found reason (e.g. DB error), hiding real failures from the client and logs. Carried as a known item since 2026-11-15.
- Re-reviewed reminder approve/PATCH/DELETE (ownership, past-date guard, validation) and public share-token access (revoked/expired checks, field selection): no defect.

### Fixes Completed
- `src/app/api/documents/[id]/route.ts`: non-PGRST116 read errors on delete now return 500.

### Tests Added/Changed
- `src/app/api/documents/[id]/__tests__/route.test.ts`: forced select error → 500, row and storage untouched (fails before the fix).

### Remaining Concerns
- Merge #105 (or this branch) soon; every day `main` stays as-is, CI is red.
- Same longstanding items: no E2E harness / no signed-in browser flows (no test account), reminder Time field vs daily cron, upload-cap TOCTOU, onboarding steps 3–4, Stripe `past_due`, leaked-password protection, `.txt`-named PDF extraction (P4).

### PR/Branch
- Branch: `claude/upbeat-newton-222c8e` (contains #105 + today's fix)

## 2026-11-17

### Quality Gates
- `main`: Build pass · Typecheck pass · Lint pass · **Unit tests FAIL (656/657)** — same aged-out "patches approved reminders" test as yesterday; `main` still unchanged since 2026-10-07.
- This branch (on top of #106): Build pass · Typecheck pass · Lint pass · Unit tests pass (666/666, 115 files) · E2E: none configured
- Browser smoke (production build, 375px): `/`, `/login`, `/signup`, `/dashboard` render with no page errors and no horizontal overflow. No Supabase env in this container, so the dashboard ran in demo passthrough; signed-in flows not exercised.

### Issues Found
- **P4:** `extractStoredDocumentText` (`src/lib/ai/document-text.ts`) chose the extractor by file name before the stored mime type. `/api/upload` sets `mime_type` from magic bytes, so a real PDF named `contract.txt` or `contract.docx` (possible when a client sends `type: application/pdf`, e.g. a script or future native client) was stored as a PDF but read as plain text or DOCX, producing garbled analysis or a failed DOCX parse. This was the open `.txt`-named PDF item from 2026-11-15.
- Re-checked `safeNextPath` and its use in login/OAuth callback (open-redirect guard): no defect.

### Fixes Completed
- `src/lib/ai/document-text.ts`: a known, server-verified mime type now picks the extractor. The file extension is only a fallback for legacy rows with an unknown/empty mime type. Applies to both analysis and the Ask reindex path.

### Tests Added/Changed
- `src/lib/ai/__tests__/document-text.test.ts` (new, 5 cases): PDF named `.txt` / `.docx` goes to the PDF extractor (both fail before the fix), each known mime routes correctly, extension fallback for unknown mime, empty text still rejected.

### Remaining Concerns
- `main` CI stays red until #104/#105/#106 (or this branch) merge. This branch contains all of them.
- Same longstanding items: no E2E harness / no signed-in browser flows (no test account), reminder Time field vs daily cron, upload-cap TOCTOU, onboarding steps 3–4, Stripe `past_due`, leaked-password protection.

### PR/Branch
- Branch: `claude/upbeat-newton-bncfbo` (contains #106 → #105 → #101–#104, plus today's fix)

## 2026-11-19

### Quality Gates
- `main`: Build pass · Typecheck pass · Lint pass · **Unit tests FAIL (656/657)**: the same aged-out "patches approved reminders" test. `main` is still unchanged since 2026-10-07, and #101–#107 are still open.
- This branch (on top of #107): Build pass · Typecheck pass · Lint pass · Unit tests pass (670/670) · E2E: none configured
- Browser smoke (production build, 375px, demo mode): `/dashboard/clauses` and `/dashboard` return 200 with no page errors and no horizontal overflow. Signed-in flows not exercised because there is no test account.

### Issues Found
- **P2:** Clause Library "Load more" (`/api/clauses` and the first page in `dashboard/clauses/page.tsx`) paginated with `created_at < cursor` only. `persistClauses` inserts all of a document's clauses in one statement, so they share one `now()` timestamp. When a 50-row page boundary fell inside one document's batch, the rest of that document's clauses were skipped silently. Any user with more than 50 clauses (about 3+ analyzed contracts) could lose clauses from the library and never know.
- **P3:** Clause Library search put the user's text unquoted inside a PostgREST `or()` filter and stripped only `%` and `,`. Parentheses, double quotes, and backslashes are logic-tree syntax there, so a search like `rent (monthly)` produced a filter PostgREST cannot parse. Verified against the mock, which now models that rule, not against live PostgREST.

### Fixes Completed
- `src/lib/db/clause-cursor.ts` (new): keyset cursor on `(created_at, id)` with a strict timestamp/uuid check, because cursor values go into the filter string. Cursors issued before this change, which carry only `createdAt`, still use the old `lt` behavior.
- `src/app/api/clauses/route.ts`, `src/app/dashboard/clauses/page.tsx`: order by `created_at desc, id desc` and use the shared cursor.
- `src/app/api/clauses/route.ts`: search swaps `( ) " \` for the LIKE `_` wildcard, so the search still matches the original text.

### Tests Added/Changed
- `src/app/api/clauses/__tests__/route.test.ts`: four new cases. Paging walks a same-timestamp batch with nothing skipped, a legacy cursor still works, forged cursor values return 400, and a search with parens or quotes returns 200 with a match. Three of them fail against the old route.
- `tests/helpers/supabase.ts`: the mock now supports multi-column `order()`, nested `or()`/`and()` with `eq`/`lt`/`ilike`, LIKE wildcards, and rejects unquoted reserved characters the way PostgREST does.

### Remaining Concerns
- `main` CI stays red until the open stack merges. This branch contains #101–#107 plus today's fix.
- The audit-log cursor (`/api/audit`) has the same `created_at`-only shape. It is low risk because events are inserted one per request, so it was left as is.
- Same longstanding items: no E2E harness or test account, reminder Time field vs daily cron, upload-cap TOCTOU, onboarding steps 3–4, Stripe `past_due`, leaked-password protection, unsubscribe link returns raw JSON.

### PR/Branch
- Branch: `claude/upbeat-newton-66882e` (on top of `claude/upbeat-newton-bncfbo` / #107)

## 2026-11-20

### Quality Gates
- `main`: Build pass · Typecheck pass · Lint pass · **Unit tests FAIL (656/657)**: the same aged-out "patches approved reminders" test. `main` is still unchanged since 2026-10-07, and #101–#108 are still open.
- This branch (on top of #108): Build pass · Typecheck pass · Lint pass · Unit tests pass (680/680, 117 files) · E2E: none configured
- Clock check: ran the whole suite with `Date` shifted +45, +90, +200 and +420 days. All 670 pre-existing tests still pass, so no more fixtures are about to age out the way the reminder tests did. The harness was confirmed to catch the aged-out test on `main`.
- Browser smoke (production build, 375px, light and dark): `/unsubscribed` in all three states renders with no page errors and no horizontal overflow. Following an unsubscribe link lands on the page. No Supabase env in this container, so the real token path was covered by unit tests only.

### Issues Found
- **P3:** The unsubscribe link in reminder and weekly digest emails (`/api/notifications/unsubscribe`) showed people raw JSON (`{"ok":true}` or an error object) in the browser.
- **P3 (privacy):** The same route returned 404 with the database error text for an unknown or malformed `user_id`, and 400 for a bad token. Anyone could use that difference to check whether a user id exists, and Postgres error strings were sent to unauthenticated callers.

### Fixes Completed
- `src/app/api/notifications/unsubscribe/route.ts`: redirects (303) to `/unsubscribed?status=done|invalid|error`. An unknown user and a bad token both read as `invalid`. Update failures, thrown errors, and missing config read as `error` and are logged server-side only. The token check and preference update are unchanged.
- `src/app/unsubscribed/page.tsx` (new, `noindex`): short confirmation, invalid-link, or error message naming the list (email reminders or weekly digest), with a link to Settings.

### Tests Added/Changed
- `src/app/api/notifications/unsubscribe/__tests__/route.test.ts` (new, 6 cases): redirect on success, digest type kept, unknown user and bad token look the same with no DB text, missing params, update failure or throw, missing config. All 6 fail against the old route.
- `src/app/unsubscribed/__tests__/page.test.tsx` (new, 4 cases): copy for each state and the Settings link.

### Remaining Concerns
- `main` CI stays red until the open stack merges. This branch contains #101–#108 plus today's fix, so it supersedes them.
- The unsubscribe link still acts on a plain GET, so an email security scanner that prefetches links could unsubscribe someone. This was already true before today. It only turns emails off and can be undone in Settings. Moving to a confirm button or RFC 8058 one-click POST is a product decision.
- Same longstanding items: no E2E harness or test account, reminder Time field vs daily cron, upload-cap TOCTOU, onboarding steps 3–4, Stripe `past_due`, leaked-password protection, audit-log cursor uses `created_at` only.

### PR/Branch
- Branch: `claude/upbeat-newton-96jspd` (on top of `claude/upbeat-newton-66882e` / #108)

## 2026-11-22

### Quality Gates
- `main`: Build pass · Typecheck pass · Lint pass · **Unit tests FAIL (656/657)**: the same aged-out "patches approved reminders" test (fixed in #104). `main` is still unchanged since 2026-10-07, and #101–#109 are still open.
- This branch (on top of #109): Build pass · Typecheck pass · Lint pass · Unit tests pass (685/685, 118 files) · E2E: none configured
- No browser pass this run: the change is a server-only admin route.

### Issues Found
- **P3:** `POST /api/admin/backfill-chunks` ran every ready document through the PDF extractor. #103 fixed this for Ask's reindex path but missed this route. DOCX, pasted-text, and image documents failed the backfill or got garbage chunks. It only runs when an operator calls it with the admin secret.
- **P3:** In the same route, the per-document chunk-count lookup ran outside the `try`. One failed lookup threw out of the loop, so the whole backfill returned 500 partway through. An embedding error was also counted as neither processed nor failed.
- Ran a sweep of every API route for an auth check: all have one (user session, cron/admin secret, share token, or Stripe signature). Service-role clients are server-only.

### Fixes Completed
- `src/app/api/admin/backfill-chunks/route.ts`: now selects `file_name`/`mime_type` and calls the shared `reindexDocumentChunksFromStorage`, which picks the extractor by stored type. Each document's lookup, download, extraction, and embedding runs inside the `try`, so one failure counts as `failed` and the loop keeps going. Auth is unchanged.

### Tests Added/Changed
- `src/app/api/admin/backfill-chunks/__tests__/route.test.ts` (new, 5 cases): missing secret gets 401; a text document is indexed without the PDF extractor; PDFs still use it; a chunk-lookup error counts as one failure and the next document still gets processed; a missing stored file counts as a failure. The text-document and lookup-error cases fail against the old route.

### Remaining Concerns
- The open stack (#101–#109, plus this PR) still needs review. Merging the newest PR covers all of them, and `main` CI stays red until that happens.
- Same longstanding items as before: no E2E harness or test account, the reminder Time field vs the daily cron, the upload-cap TOCTOU race, onboarding steps 3–4, Stripe `past_due`, leaked-password protection, the audit-log cursor, and unsubscribe-on-GET.

### PR/Branch
- Branch: `claude/upbeat-newton-1f12u7` (on top of `claude/upbeat-newton-96jspd` / #109)

## 2026-11-23

### Quality Gates
- `main`: Lint pass · Typecheck pass · **Unit tests FAIL (656/657)**, the same aged-out reminder PATCH test fixed in #104. `main` is unchanged since 2026-10-07.
- `claude/web-stabilization` (new; starts at #110's head, which already contains #101–#109 and `main`): Build pass · Typecheck pass · Lint pass · Unit tests pass (685/685, 118 files) · E2E: none configured
- Time-bomb sweep: ran the full suite with the clock moved forward 45, 120 and 365 days (a Node preload that shifts `Date`, checked with a probe test). All 685 pass at every offset, so no fixture dates age out within a year.
- Browser pass (`next start`, no Supabase env, 375px, light and dark): crawled 30 linked pages. No horizontal overflow, no runtime errors, no broken internal links. The only error was `/reset-password` throwing "Missing NEXT_PUBLIC_SUPABASE_URL" with no env. That only happens locally; production has the env.

### Issues Found
- No new P0–P2 defects. Reviewed by hand: the conversations and messages routes, the public share digest and share revoke (token, revoked and expiry checks; owner-scoped revoke), and reminder PATCH/DELETE (ownership, sent/dismissed guards, past-date guard).
- P4, not fixed: `GET /api/conversations/[id]/messages` returns the raw DB error text on a 500 (for example, a malformed id). It is owner-scoped, so nothing leaks across users. This is cosmetic.

### Fixes Completed
- None in code. Created the long-lived `claude/web-stabilization` branch the routine asks for, at #110's head, so one PR now covers the whole open stack (#101–#110).

### Tests Added/Changed
- None.

### Remaining Concerns
- `main` CI stays red until the stack merges. Merging `claude/web-stabilization` (or #110) covers all of #101–#110.
- Core flows (sign-in, upload, analysis, reminder approval) are still not exercised end to end: there is no Playwright harness, test account or staging env (mobile S06, blocked on the owner).
- Same longstanding items as before: the reminder Time field vs the daily cron, the upload-cap TOCTOU race, onboarding steps 3–4, Stripe `past_due`, leaked-password protection, the audit-log cursor, and unsubscribe-on-GET.

### PR/Branch
- Branch: `claude/web-stabilization`

## 2026-11-23 (follow-up)

- The owner approved merging. PR #111 (`claude/web-stabilization`, which contains all of #101–#110) was squash-merged to `main` as `ddee0be`. #101–#110 were closed as superseded. `main` unit tests pass again (685/685). The Vercel production deploy of `ddee0be` is Ready, with no runtime errors in the hour after it.
- `claude/web-stabilization` was reset to the new `main`.

## 2026-11-24

### Quality Gates
- `main` (`8de92f0`): Build pass · Typecheck pass · Lint pass · Unit tests pass (685/685, 118 files) · E2E: none configured
- This branch: Build pass · Typecheck pass · Lint pass · Unit tests pass (688/688, 118 files) · E2E: none configured
- No browser pass this run: the change is server-only.

### Issues Found
- **P3:** `POST /api/reminders`, `PATCH /api/profile`, and `PATCH /api/settings/notifications` called `request.json()` without a fallback. A body that wasn't valid JSON threw out of the handler, so the caller got Next's generic 500 instead of the 400 validation error every other mutation route returns. Nothing was written in either case. This matters more once a second client (mobile, bearer auth) calls these routes.
- Also reviewed with no defects found: reminder approve (ownership, status and past-date guards), document PATCH/DELETE (owner path check, row-first delete), share create (Pro gate, ownership), document export (ownership, quota, filename slug), and the Resend webhook (signature verified before any DB work).

### Fixes Completed
- The three routes now use `request.json().catch(() => null)`, the same pattern as the other routes, so a malformed body fails schema validation with a 400. Auth and validation order are unchanged.

### Tests Added/Changed
- One malformed-body case each in `src/app/api/reminders/__tests__/route.test.ts`, `src/app/api/profile/__tests__/route.test.ts`, and `src/app/api/settings/notifications/__tests__/route.test.ts`. All three fail against the old routes.

### Remaining Concerns
- Same longstanding items: no E2E harness, test account or staging env, the reminder Time field vs the daily cron, the upload-cap TOCTOU race, onboarding steps 3–4, Stripe `past_due`, leaked-password protection, the audit-log cursor, and unsubscribe-on-GET.

### PR/Branch
- Branch: `claude/web-stabilization` (also pushed as `claude/upbeat-newton-n51c5d`)
## 2026-11-25

### Quality Gates
- `main` (`8de92f0`): Build pass · Typecheck pass · Lint pass · Unit tests pass (685/685, 118 files) · E2E: none configured
- This branch: Build pass · Typecheck pass · Lint pass · Unit tests pass (689/689, 118 files, after merging the 2026-11-24 commit) · E2E: none configured
- No browser pass this run. The fix is in an API route and is covered by a route test.

### Issues Found
- **P2:** In the clause library, clicking a category filter returned no clauses when the category had more than one word, a hyphen, or capitals after the first letter (for example "Limitation of Liability", "Auto-Renewal", "IP"). The facets show categories exactly as stored, and the analysis model writes them as free text. `GET /api/clauses` title-cased each filter value ("Limitation Of Liability", "Auto Renewal", "Ip") before matching exactly, so these values never matched. A read-only count on production showed 1 of 40 stored clauses already has a category like this.
- Reviewed and found no defects: `POST /api/reminders/[id]/approve` (ownership, sent/dismissed guard, past-date guard), `GET/PATCH /api/settings/notifications` and every writer of `notification_preferences` (each stored key is in the PATCH allowlist), and `GET /api/ask/usage`.

### Fixes Completed
- `src/app/api/clauses/route.ts`: the category filter now matches the stored value exactly. It also still matches the title-cased form, so slug-style values like `category=renewal` keep working.

### Tests Added/Changed
- `src/app/api/clauses/__tests__/route.test.ts`: new case filtering on "Limitation of Liability", "Auto-Renewal" and "IP". It fails against the old route (0 results instead of 3). The existing slug-style test still passes.

### Remaining Concerns
- The UI joins selected categories with commas, and the API splits on commas. A stored category that contains a comma still can't be filtered. None exist in production today.
- Same longstanding items as before: no E2E harness, test account or staging env; the reminder Time field vs the daily cron; the upload-cap TOCTOU race; onboarding steps 3–4; Stripe `past_due`; leaked-password protection; the audit-log cursor; unsubscribe-on-GET.

### PR/Branch
- Branch: `claude/web-stabilization`

## 2026-11-26

### Quality Gates
- `main` (`8de92f0`) is unchanged since the last run.
- This branch: Build pass · Typecheck pass · Lint pass · Unit tests pass (692/692, 118 files) · E2E: none configured
- No browser pass this run. The fix is a server-only cron route, covered by route tests.

### Issues Found
- **P2:** Uploads could get stuck in `pending` forever. The upload route inserts the document as `pending` and starts analysis in an `after()` callback. If that callback died before it claimed the document (a killed instance, or a transient Supabase error on the first read or claim), nothing ever picked the document up again. `recover-stuck-analyses` only looked at `analyzing` rows with an old `analysis_started_at`, and Re-analyze only works on `failed` documents. The detail page would show "Analyzing" forever, even though its copy says the recovery job requeues stuck documents. A read-only check on production found no `pending` documents today, so this is a latent bug, not an active one.
- Reviewed with no defects found: `GET /api/compare` (owner-scoped on both documents and their clauses, with the Q&A quota checked first), `POST /api/documents/[id]/reanalyze` and `/analyze` (status guards, `AlreadyAnalyzingError` mapped to 409), and `/api/onboarding/complete` and `/api/onboarding/tour`.

### Fixes Completed
- `src/lib/ai/run-analysis.ts`: `claimAnalysisAttempt` takes a new `requirePending` option. The claim only succeeds while the row is still `pending`, so it can't race an upload callback that has already started.
- `src/app/api/admin/recover-stuck-analyses/route.ts`: the sweep now also picks up `pending` documents created more than 10 minutes ago (up to 20 per run), claims them that way, and runs the analysis. From there the existing attempt cap and `stuck_timeout` handling apply. Auth is unchanged.

### Tests Added/Changed
- `src/app/api/admin/recover-stuck-analyses/__tests__/route.test.ts`: 3 new cases.
  - A stale `pending` upload is analyzed and ends up `ready`.
  - A fresh `pending` upload is left alone.
  - A `pending` candidate that started analyzing after it was listed is skipped, not claimed again.
  - Two of these fail against the old route.

### Remaining Concerns
- Each sweep now handles up to 40 documents in one 300s function. That is fine at today's volume, but it is worth splitting if many uploads ever stall at once.
- Same longstanding items as before: no E2E harness, test account or staging env; the reminder Time field vs the daily cron; the upload-cap TOCTOU race; onboarding steps 3–4; Stripe `past_due`; leaked-password protection; the audit-log cursor; unsubscribe-on-GET; comma-containing clause categories.

### PR/Branch
- Branch: `claude/web-stabilization` (PR #113)

## 2026-11-27

### Quality Gates
- `main` (`8de92f0`) is unchanged since the last run.
- This branch: Build pass · Typecheck pass · Lint pass · Unit tests pass (695/695, 118 files) · E2E: none configured
- No browser pass this run. The fix is in a client hook and is covered by hook tests.

### Issues Found
- **P2:** In `useReminders`, approve, ignore and edit only handled non-OK responses. If the request itself failed (offline, dropped connection), the optimistic change stayed on screen: a suggested reminder disappeared or showed as approved even though nothing was saved. No error was shown, and the promise rejected unhandled. For an edit, the modal just stayed open with no message. Affects the Reminders page and the document Reminders section.
- Reviewed with no defects found: `POST /api/reminders/[id]/approve` and the reminder email dispatcher (`/api/notifications/dispatch`).
- Latent, not fixed: the dispatcher re-selects reminders it skips (email turned off, no address) or fails to send, oldest first, with a cap of 100. If more than 100 of these build up, newer due reminders would never be reached. A read-only check on production found 0 due unsent reminders, so this isn't happening. A fix would mean deciding what status a skipped reminder gets, which is a product decision.

### Fixes Completed
- `src/lib/hooks/use-reminders.ts`: each mutation's request is now inside `try/catch`. A network failure rolls back the optimistic change the same way a server error does, sets the usual "Unable to approve/ignore/update reminder." message, and returns `null`/`false` instead of throwing.

### Tests Added/Changed
- `src/lib/hooks/__tests__/use-reminders.test.ts`: 3 new cases, one each for approve, dismiss and update when `fetch` rejects. All 3 fail against the old hook.

### Remaining Concerns
- The dispatcher backlog item above.
- Same longstanding items as before: no E2E harness, test account or staging env; the reminder Time field vs the daily cron; the upload-cap TOCTOU race; onboarding steps 3–4; Stripe `past_due`; leaked-password protection; the audit-log cursor; unsubscribe-on-GET; comma-containing clause categories.

### PR/Branch
- Branch: `claude/web-stabilization` (PR #113)

## 2026-11-28

### Quality Gates
- `main` (`8de92f0`) is unchanged since the last run.
- This branch: Build pass · Typecheck pass · Lint pass · Unit tests pass (697/697, 118 files) · E2E: none configured
- No browser pass this run. The fix is in a server-only cron job and is covered by unit tests.

### Issues Found
- **P2 (latent):** The weekly digest job (`sendWeeklyDigests`) loaded the 100 oldest users of any plan and only then dropped the non-Pro ones. Once there are more than 100 users, Pro users who signed up later would never get a digest, and nothing would report it. A read-only count on production shows 9 users (1 Pro), so no one is affected yet.
- **P3:** If writing the "failed" audit row threw, the error escaped the loop. The cron returned 500 and every later user was skipped.
- Reviewed with no defects found: `/api/notifications/weekly-digest` (cron/dispatch secret check, then the env checks) and the digest builder (every query is scoped to the user, only approved reminders are included).

### Fixes Completed
- `src/lib/notifications/weekly-digest.ts`: candidates are now queried with `subscription_tier = 'pro'`, ordered by `created_at` then `id`, and fetched 100 at a time with `range()`, up to 5,000 users. `getUserPlan` is still checked for each user. A failed write of the "failed" audit row is now swallowed, so the loop keeps going.

### Tests Added/Changed
- `src/lib/notifications/__tests__/weekly-digest.test.ts`: 2 new cases.
  - A Pro user who signed up after 150 free users still gets a digest.
  - 120 Pro users are all processed.
  - Both fail against the old code.
- `tests/helpers/supabase.ts`: the query mock now supports `range()`.

### Remaining Concerns
- The reminder dispatcher still has its 100-row backlog cap (see 2026-11-27). Fixing it needs a product decision on what status a skipped reminder gets.
- Same longstanding items as before: no E2E harness, test account or staging env; the reminder Time field vs the daily cron; the upload-cap TOCTOU race; onboarding steps 3–4; Stripe `past_due`; leaked-password protection; the audit-log cursor; unsubscribe-on-GET; comma-containing clause categories.

### PR/Branch
- Branch: `claude/web-stabilization` (PR #113)

## 2026-11-29

### Quality Gates
- `main` (`8de92f0`) is unchanged since the last run.
- This branch: Build pass · Typecheck pass · Lint pass · Unit tests pass (702/702, 119 files) · E2E: none configured
- No browser pass this run. The fix is in the demo seed data and is covered by unit and route tests.

### Issues Found
- **P2:** "Load sample contracts" on the empty dashboard (`POST /api/seed-demo`) seeded hardcoded dates. The demo auto-policy reminder was dated 2026-11-15, so a new user who loaded the samples today got a suggested reminder that was already in the past. Approving it returned 409 ("This reminder's date has already passed"). The policy renewal date (2026-12-15) would pass in two weeks, and the other demo dates would age out in 2027 and 2028.

### Fixes Completed
- `src/lib/db/seed-demo.ts`: `getDemoDocuments(now)` now builds every demo date relative to today (UTC). The term lengths and notice windows the demo copy describes are kept: a 12-month lease with a 60-day notice, a 6-month policy with a 30-day review, and a 2-year NDA. Source quotes that name a date use the computed date.

### Tests Added/Changed
- `src/lib/db/__tests__/seed-demo.test.ts` (new, 4 cases): reminders and key dates stay in the future at three different clock times, and the term and notice lengths stay correct.
- `src/app/api/seed-demo/__tests__/route.test.ts`: new case with the clock set to 2031, checking that the seeded reminders, dates and end dates are upcoming.
- All 5 new cases fail against the old seed data.

### Remaining Concerns
- Demo portfolios seeded before this fix keep their old dates. Users can delete them or edit the reminder.
- Same longstanding items as before: no E2E harness, test account or staging env; the reminder dispatcher's 100-row backlog cap; the reminder Time field vs the daily cron; the upload-cap TOCTOU race; onboarding steps 3–4; Stripe `past_due`; leaked-password protection; the audit-log cursor; unsubscribe-on-GET; comma-containing clause categories.

### PR/Branch
- Branch: `claude/web-stabilization` (PR #113)

## 2026-11-30

### Quality Gates
- `main` (`8de92f0`) is unchanged since the last run.
- This branch: Build pass · Typecheck pass · Lint pass · Unit tests pass (703/703, 119 files) · E2E: none configured
- No browser pass this run. The fix is server-only and covered by route tests. Outbound requests to the production site are blocked from this container.

### Issues Found
- **P2 (needs owner decision, not fixed):** The upload UI says "PDF up to 25 MB" (upload modal, empty dashboard, welcome page), and the route accepts up to 25 MB. But files go through a Vercel function, and Vercel caps request bodies at 4.5 MB. Any file between 4.5 and 25 MB is likely rejected by the platform before it reaches the app. The user sees "That file is too large to upload", which contradicts the stated limit. Large scanned PDFs are the files most likely to hit this. Read-only check on production: 10 documents, the largest is 2.4 MB, and none are over 4.5 MB. That fits the cap but doesn't prove it. I couldn't probe production from here.
- **P3:** `POST /api/upload` called `request.formData()` without a guard. A non-multipart or malformed body threw and returned a generic 500 instead of a 400. Reproduced with Node's `Request`. This matters for API clients, including the planned mobile app.
- Reviewed with no defects found: `GET/PATCH/DELETE /api/documents/[id]` (owner-scoped, storage-path ownership check, delete order) and `GET /api/documents/[id]/suggested-questions` (generation lock, quota gate, polling on the client side is capped). Also reviewed `POST /api/notifications/webhook` (signature checked first, no secrets in responses).

### Fixes Completed
- `src/app/api/upload/route.ts`: an unparseable form body now returns 400 "Invalid upload." with the usual `issues` shape. Nothing is written to storage.

### Tests Added/Changed
- `src/app/api/upload/__tests__/route.test.ts`: new case covering a JSON body and a broken multipart body. Both return 400 and nothing is uploaded. It fails against the old route.

### Remaining Concerns
- The 4.5 MB vs 25 MB upload limit above. There are two ways to fix it: upload straight to Supabase Storage with a signed upload URL and then register the document through the API (keeps 25 MB, but it's an architecture change), or lower the stated limit to about 4 MB. The owner should pick one. A quick manual check: upload a 6–10 MB PDF on production.
- Same longstanding items as before: no E2E harness, test account or staging env; the reminder dispatcher's 100-row backlog cap; the reminder Time field vs the daily cron; the upload-cap TOCTOU race; onboarding steps 3–4; Stripe `past_due`; leaked-password protection; the audit-log cursor; unsubscribe-on-GET; comma-containing clause categories.

### PR/Branch
- Branch: `claude/web-stabilization` (PR #113)

## 2026-12-01

### Quality Gates
- `main` (`8de92f0`) is unchanged since the last run.
- This branch: Build pass · Typecheck pass · Lint pass · Unit tests pass (704/704, 119 files) · E2E: none configured
- Browser pass (`next start`, no Supabase env, 375px): 7 dashboard pages (home, reminders, documents, clauses, settings, compare, insights). No horizontal overflow and no runtime errors.
- Production: Vercel shows no runtime errors in the last 7 days. The Supabase security advisors list only known items: `vector` in `public`, `delete_account` callable by `authenticated` (intentional, guarded by `auth.uid()`), and leaked-password protection is off.

### Issues Found
- **P3 (security):** The CSV export (`GET /api/documents/[id]/export?format=csv`) wrote clause titles, quotes and explanations, and date descriptions, as raw cell values. A cell that starts with `=`, `+`, `-`, `@`, tab or CR runs as a formula when the file is opened in Excel, Sheets or Numbers. This text comes from the uploaded contract and the AI output, so a crafted contract could put a `=HYPERLINK(...)` or DDE payload into a user's export.
- Reviewed with no defects found: share create, list and revoke (owner-scoped, Pro gate, revoked and expired tokens rejected), the billing portal, `/api/ask/usage` and the Q&A quota counter (confirmed that `postgrest-js` 2.107 clones request state per `select`, so the reused builder is safe), and PDF export with non-Latin text (renders without throwing).

### Fixes Completed
- `src/lib/exports/csv.ts`: any field that starts with a formula trigger now gets a leading apostrophe, per OWASP's CSV injection guidance. Spreadsheet apps show it as text. ISO dates and ordinary text are unchanged.

### Tests Added/Changed
- `src/lib/exports/__tests__/renderers.test.ts`: new case covering `=`, `+`, `-`, `@` and tab-prefixed values in the clause and date CSVs, and checking that ordinary values are unchanged. It fails against the old serializer.

### Remaining Concerns
- Values that really start with `-` (for example a bulleted quote) now show a leading `'` in plain-text CSV viewers. This is the usual trade-off for this guard.
- Still waiting on the owner: the 4.5 MB Vercel body cap vs the stated 25 MB upload limit (see 2026-11-30).
- Same longstanding items as before: no E2E harness, test account or staging env; the reminder dispatcher's 100-row backlog cap; the reminder Time field vs the daily cron; the upload-cap TOCTOU race; onboarding steps 3–4; Stripe `past_due`; leaked-password protection; the audit-log cursor; unsubscribe-on-GET; comma-containing clause categories.

### PR/Branch
- Branch: `claude/web-stabilization` (PR #113)

## 2026-12-02

### Quality Gates
- `main` (`8de92f0`) is unchanged since the last run.
- This branch: Build pass · Typecheck pass · Lint pass · Unit tests pass (707/707, 119 files) · E2E: none configured
- No browser pass this run. The fix is in a server-only webhook route and is covered by route tests.

### Issues Found
- **P2 (billing):** The Stripe webhook (`POST /api/billing/webhook`) returned 200 even when it failed to apply the plan change. If the `billing_customers` lookup or the `users.subscription_tier` update hit a database error, the route logged a warning and still acknowledged the event. Stripe treats a 2xx as delivered and never retries, so a user who had just paid would stay on Free (or a cancelled user would keep Pro) with nothing to correct it.
- Reviewed with no defects found: `POST /api/billing/checkout` (auth, already-Pro 409, config check, customer race handled) and `GET/POST /api/reminders` (owner-scoped list, document ownership checked on create).

### Fixes Completed
- `src/app/api/billing/webhook/route.ts`: a lookup or update error now returns 500 so Stripe retries the event (retries are idempotent: they set the same tier). The lookup uses `maybeSingle()`, so an unknown customer (for example, a deleted account) is still acknowledged with 200 instead of being retried for days. The response body has no database text. Signature checking is unchanged.

### Tests Added/Changed
- `src/app/api/billing/webhook/__tests__/route.test.ts`: 3 new cases. A failed tier update returns 500 and the retry then upgrades the user. A failed customer lookup returns 500 and leaves the tier alone. An unknown customer is still acknowledged with 200. The first two fail against the old route.

### Remaining Concerns
- Still waiting on the owner: the 4.5 MB Vercel body cap vs the stated 25 MB upload limit (see 2026-11-30).
- Same longstanding items as before: no E2E harness, test account or staging env; the reminder dispatcher's 100-row backlog cap; the reminder Time field vs the daily cron; the upload-cap TOCTOU race; onboarding steps 3–4; Stripe `past_due`; leaked-password protection; the audit-log cursor; unsubscribe-on-GET; comma-containing clause categories.

### PR/Branch
- Branch: `claude/web-stabilization` (PR #113)

## 2026-12-03

### Quality Gates
- `main` (`8de92f0`) is unchanged since the last run.
- This branch: Build pass · Typecheck pass · Lint pass · Unit tests pass (707/707, 119 files) · E2E: none configured
- No browser pass this run. The fix is in two server-only API routes and is covered by route tests.
- Production: Vercel shows no runtime errors in the last 7 days.

### Issues Found
- **P3:** Portfolio Ask (`POST /api/ask/portfolio`) created the conversation and saved the user's question before checking whether any documents were indexed. With an empty portfolio it returned 409 `PORTFOLIO_EMPTY` but left behind a conversation with an unanswered question, which then showed up in the Ask history sidebar. The client never gets the new conversation id on a 409, so every retry added another one. Document Ask (`POST /api/documents/[id]/ask`) had the same problem on the `DOC_NOT_INDEXED` path.
- Reviewed with no defects found: `GET /api/clauses` (owner-scoped count and list, ilike escaping), `GET /api/audit` (Pro gate, owner-scoped), `POST /api/seed-demo` (empty-portfolio guard, rollback on failure), `GET /api/documents`, `GET /api/conversations`, the reminder edit modal, and the document reminders section. `match_portfolio_chunks` is scoped by `auth.uid()`.
- P4, not fixed: `/api/clauses?documentId=` and the `/api/audit` cursor aren't format-checked, so a malformed value returns a 500 with the database error text. Both are owner-scoped, so nothing leaks across users.

### Fixes Completed
- Both Ask routes now embed the question and match chunks (including document Ask's inline reindex) before creating the conversation or saving the message. The empty or unindexed 409 now leaves nothing in `qa_conversations` or `qa_messages`. Quota, auth, and the answer path are unchanged. A side effect: an unknown `conversationId` combined with an empty portfolio now returns 409 instead of 404.

### Tests Added/Changed
- `src/app/api/ask/portfolio/__tests__/route.test.ts` and `src/app/api/documents/[id]/ask/__tests__/route.test.ts`: the existing 409 cases now also check that no conversation or message was stored. Both fail against the old routes.

### Remaining Concerns
- Conversations already orphaned this way stay in users' history. They are harmless, and a user can ignore them.
- Still waiting on the owner: the 4.5 MB Vercel body cap vs the stated 25 MB upload limit (see 2026-11-30).
- Same longstanding items as before: no E2E harness, test account or staging env; the reminder dispatcher's 100-row backlog cap; the reminder Time field vs the daily cron; the upload-cap TOCTOU race; onboarding steps 3–4; Stripe `past_due`; leaked-password protection; the audit-log cursor; unsubscribe-on-GET; comma-containing clause categories.

### PR/Branch
- Branch: `claude/web-stabilization` (PR #113)

## 2026-12-04

### Quality Gates
- `main` (`8de92f0`) is unchanged since the last run.
- This branch: Build pass · Typecheck pass · Lint pass · Unit tests pass (711/711, 120 files) · E2E: none configured
- No browser pass this run. The fix is in two server-only API routes and is covered by route tests.

### Issues Found
- **P3 (data integrity):** Reminder approve (`POST /api/reminders/[id]/approve`), edit (`PATCH /api/reminders/[id]`) and dismiss (`DELETE /api/reminders/[id]`) checked the reminder's status on a read and then wrote with no status condition. If the email dispatcher sent the reminder between the two, approve flipped it from `sent` back to `approved` (stuck there forever, since `sent_at` is already set), edit silently changed a sent reminder, and dismiss turned `sent` into `ignored`. No duplicate email is possible (the dispatcher also requires `sent_at` is null), but the reminder's history became wrong. The window is small and only around the daily cron.

### Fixes Completed
- The write itself now re-checks the status: approve and edit only update `suggested`/`approved` rows, and dismiss never touches a `sent` row. If the row changed in between, the route returns 409 `REMINDER_CHANGED` ("This reminder changed since you opened it. Refresh to see its current status."), which the reminders hook already shows. All other behavior is unchanged.

### Tests Added/Changed
- `src/app/api/reminders/[id]/__tests__/status-race.test.ts` (new, 4 cases): marks the reminder sent right after the route's read and checks approve, edit and dismiss each return 409 and leave it `sent`; plus a normal edit → approve → dismiss sequence. The three race cases fail against the old routes.

### Remaining Concerns
- Still waiting on the owner: the 4.5 MB Vercel body cap vs the stated 25 MB upload limit (see 2026-11-30).
- Same longstanding items as before: no E2E harness, test account or staging env; the reminder dispatcher's 100-row backlog cap; the reminder Time field vs the daily cron; the upload-cap TOCTOU race; onboarding steps 3–4; Stripe `past_due`; leaked-password protection; the audit-log cursor; unsubscribe-on-GET; comma-containing clause categories.

### PR/Branch
- Branch: `claude/web-stabilization` (PR #113)

## 2026-12-05

### Quality Gates
- `main` (`8de92f0`) is unchanged since the last run.
- This branch: Build pass · Typecheck pass · Lint pass · Unit tests pass (716/716, 120 files) · E2E: none configured
- No browser pass this run. The fix is in server-only webhook code and is covered by unit tests. Vercel production runtime logs for the last 7 days are empty.

### Issues Found
- **P2 (email deliverability):** The Resend webhook only turned email off for a hard bounce when `data.bounce.type` was `"hard"`. Resend's documentation shows the SES values, `"Permanent"` for a hard bounce and `"Transient"`/`"Temporary"` for a soft one, so a real hard bounce never matched. Clausly kept sending reminders and digests to addresses that don't exist, which hurts sender reputation and makes it more likely that Resend suspends the account. The tests had invented `"hard"`/`"soft"` values, so they never caught it. Complaints were handled correctly.
- P3, not fixed: the webhook returns 400 for event types it doesn't handle (for example `email.sent` or `email.failed`). Resend retries non-2xx responses, so if the endpoint is subscribed to more than the six handled types, those events are retried and the endpoint may be flagged. This depends on the endpoint's subscription settings in the Resend dashboard, which I can't see from here.

### Fixes Completed
- `src/lib/notifications/webhook.ts`: a bounce is treated as hard when `bounce.type` is `Permanent` (any case), or `hard` for older payloads. `Transient`, `Temporary` and `Undetermined` still leave email on. Logging and dedup are unchanged.

### Tests Added/Changed
- `src/lib/notifications/__tests__/webhook.test.ts`: 5 new cases. `Permanent`/`permanent` bounces turn email off and bump the preferences version. `Transient`/`Temporary`/`Undetermined` leave email on. The two `Permanent` cases fail against the old code.

### Remaining Concerns
- Users who hard-bounced before this fix still have email turned on. The `usage_metrics` rows with `job_type = 'email_webhook'` and `error_message = 'Resend bounce: Permanent.'` identify them, if the owner wants a one-off cleanup.
- The owner should check which events the Resend webhook is subscribed to (see the P3 above).
- Still waiting on the owner: the 4.5 MB Vercel body cap vs the stated 25 MB upload limit (see 2026-11-30).
- Same longstanding items as before: no E2E harness, test account or staging env; the reminder dispatcher's 100-row backlog cap; the reminder Time field vs the daily cron; the upload-cap TOCTOU race; onboarding steps 3–4; Stripe `past_due`; leaked-password protection; the audit-log cursor; unsubscribe-on-GET; comma-containing clause categories.

### PR/Branch
- Branch: `claude/web-stabilization` (PR #113)

## 2026-12-06

### Quality Gates
- `main` (`8de92f0`) is unchanged since the last run.
- This branch: Build pass · Typecheck pass · Lint pass · Unit tests pass (719/719, 122 files) · E2E: none configured
- No browser pass this run. There is no Supabase env in this container, so the documents list can't load real rows; the fix is covered by a page-level test.

### Issues Found
- **P2:** The "Ends soonest" sort on `/dashboard/documents` didn't sort. It parsed the display string (`ends`), which is `"—"` for any document with no end date (still processing, failed, or a contract with no end date). That gives `NaN`, the comparator returned `NaN`, and the list came back in an arbitrary order. With one undated document among five, the dated ones weren't in date order either. Reproduced in Node before the fix.
- P3, not fixed: the reminder edit fields allow 120 characters for the title and 500 for the description, but AI suggestions may have up to 160 and 2000. If a suggestion's text is over the limit and the user edits that field without shortening it below the limit, the save fails with a generic "Invalid reminder" 400. Saves that leave those fields alone are fine, because the modal only sends changed fields. This is rare, and picking the right limit is a product call.

### Fixes Completed
- `src/lib/document-sort.ts` (new): `compareByEndDate` sorts on the ISO `endsDate`, earliest first, and puts undated documents last. `src/app/dashboard/documents/page.tsx` uses it. The other sorts are unchanged.

### Tests Added/Changed
- `src/app/dashboard/documents/__tests__/page.test.tsx` (new): renders the page, picks "Ends soonest", and checks the order. It fails against the old sort.
- `src/lib/__tests__/document-sort.test.ts` (new, 2 cases): ordering with undated documents last, and the same result whatever the input order.

### Remaining Concerns
- Still waiting on the owner: the 4.5 MB Vercel body cap vs the stated 25 MB upload limit (see 2026-11-30), and the Resend webhook event subscription and hard-bounce cleanup (see 2026-12-05).
- Same longstanding items as before: no E2E harness, test account or staging env; the reminder dispatcher's 100-row backlog cap; the reminder Time field vs the daily cron; the upload-cap TOCTOU race; onboarding steps 3–4; Stripe `past_due`; leaked-password protection; the audit-log cursor; unsubscribe-on-GET; comma-containing clause categories.

### PR/Branch
- Branch: `claude/web-stabilization` (PR #113)

## 2026-12-07

### Quality Gates
- `main` (`8de92f0`) is unchanged since the last run.
- This branch: Build pass · Typecheck pass · Lint pass · Unit tests pass (731/731, 123 files; also all pass with `TZ=America/New_York` and `TZ=Asia/Tokyo`) · E2E: none configured
- No browser pass this run. There is no Supabase env in this container, so a real document can't load. The fix is covered by unit tests run in three timezones.

### Issues Found
- **P2:** The day countdown on a document's Dates tab (Effective, Notice deadline, Ends) was off by one for anyone outside UTC, depending on the time of day. `daysUntil` in `src/lib/utils.ts` parsed `"2026-12-08"` as UTC midnight and took the ceiling of the hours left. A New York user on the evening of Dec 7 saw `0d` for a notice deadline due the next day. A Tokyo user on the deadline day saw `1d`. The reminders list already counts local calendar days, so the two screens disagreed. Reproduced in Node with both zones before the fix.

### Fixes Completed
- `src/lib/utils.ts`: `daysUntil` now counts whole calendar days from local today. A date-only string is read as that local day, and it rounds instead of taking the ceiling, so a DST change doesn't shift the count. Its only callers are the Dates tab and that tab's test.

### Tests Added/Changed
- `src/lib/__tests__/utils-days-until.test.ts` (new, 4 cases × 3 timezones): late evening, early morning, across a DST change, and a `Date` input. The cases pin `TZ` to New York, Tokyo and UTC. The evening/morning cases fail against the old code in New York and Tokyo.

### Remaining Concerns
- Still waiting on the owner: the 4.5 MB Vercel body cap vs the stated 25 MB upload limit (see 2026-11-30), and the Resend webhook event subscription and hard-bounce cleanup (see 2026-12-05).
- Same longstanding items as before: no E2E harness, test account or staging env; the reminder dispatcher's 100-row backlog cap; the reminder Time field vs the daily cron; the upload-cap TOCTOU race; onboarding steps 3–4; Stripe `past_due`; leaked-password protection; the audit-log cursor; unsubscribe-on-GET; comma-containing clause categories; reminder edit length limits vs AI suggestions (see 2026-12-06).

### PR/Branch
- Branch: `claude/web-stabilization` (PR #113)

## 2026-12-08

### Quality Gates
- `main` (`8de92f0`) is unchanged since the last run.
- This branch: Build pass · Typecheck pass · Lint pass · Unit tests pass (734/734, 124 files) · E2E: none configured
- Browser pass (`next start`, no Supabase env so demo data, 375px, light and dark): dashboard, documents, document detail, reminders, clauses, compare, insights, settings and help. No horizontal overflow and no page or console errors. On the document page, the tabs work by click and keyboard, the `?clause=` deep link opens Clauses, and the tab bar looks the same as before.

### Issues Found
- **P3 (accessibility):** The section switcher on a document page (Summary, Clauses, Dates, Reminders, Ask Clausly) was a row of plain buttons. Nothing marked which section was active, so screen-reader users couldn't tell where they were, and the panel had no link to its tab.
- P3, not fixed: `POST /api/documents/[id]/analyze` runs the analysis inside the request but, unlike `reanalyze`, doesn't set `maxDuration = 300`. The web app doesn't call it (upload and re-analyze use other routes), so nothing breaks today. It matters if a future client (mobile) uses it.
- Reviewed with no defect found: document GET/PATCH/DELETE (owner-scoped, storage-path check), the analyze and re-analyze routes, share create and list (Pro gate, owner check), compare (quota gate, owner checks), and the analysis-gate retry and polling flow.

### Fixes Completed
- `src/components/dashboard/document-view.tsx`: the tab bar is now a `DocumentTabs` component that uses the ARIA tabs pattern (`tablist`/`tab`/`tabpanel`, `aria-selected`, `aria-controls`/`aria-labelledby`). The Left and Right arrow keys, Home and End move between tabs, and only the active tab is in the Tab order. It looks the same as before.

### Tests Added/Changed
- `src/components/dashboard/__tests__/document-tabs.test.tsx` (new, 3 cases): roles and selected state, click selection, and keyboard navigation with focus.

### Remaining Concerns
- Still waiting on the owner: the 4.5 MB Vercel body cap vs the stated 25 MB upload limit (see 2026-11-30), and the Resend webhook event subscription and hard-bounce cleanup (see 2026-12-05).
- Same longstanding items as before: no E2E harness, test account or staging env; the reminder dispatcher's 100-row backlog cap; the reminder Time field vs the daily cron; the upload-cap TOCTOU race; onboarding steps 3–4; Stripe `past_due`; leaked-password protection; the audit-log cursor; unsubscribe-on-GET; comma-containing clause categories; reminder edit length limits vs AI suggestions; the analyze route's `maxDuration` (above).

### PR/Branch
- Branch: `claude/web-stabilization` (PR #113)

## 2026-12-09

### Quality Gates
- `main` (`8de92f0`) is unchanged since the last run.
- This branch: Build pass · Typecheck pass · Lint pass · Unit tests pass (735/735, 124 files) · E2E: none configured
- Browser pass (`next start`, no Supabase env so demo data, 375px, light and dark): `/dashboard` renders with no horizontal overflow and no page errors. The demo data has no past-due pending reminders, so the fix itself is covered by a page-level test.

### Issues Found
- **P2:** The dashboard's "Upcoming attention" list sorted pending reminders by `daysAway` ascending and kept the first 4. Past-due suggestions have negative values, so they always came first. Four expired suggestions pushed a real deadline (for example an approved notice reminder 5 days out) off the list entirely, and the expired rows showed as "-44 days". Reproduced with a page test before the fix.
- Reviewed with no defect found: reminder create (owner check on the document), share revoke, conversations list, onboarding complete/tour, the upload modal's abort and retry flow.
- P4, not fixed: the dashboard eyebrow weekday and day counts are computed on the server in UTC, so late in the evening in the Americas they can read one day ahead.

### Fixes Completed
- `src/app/dashboard/page.tsx`: future reminders come first, soonest first. Past-due ones follow, most recent first. Past rows show the number of days with a "days late" label, matching the Reminders page. The headline count and the filters are unchanged.

### Tests Added/Changed
- `src/app/dashboard/__tests__/page.test.tsx`: new case with four expired suggestions and one approved reminder 5 days out. It checks the upcoming one is listed first, no negative counts are shown, and past rows say "days late". It fails against the old sort.

### Remaining Concerns
- Still waiting on the owner: the 4.5 MB Vercel body cap vs the stated 25 MB upload limit (see 2026-11-30), and the Resend webhook event subscription and hard-bounce cleanup (see 2026-12-05).
- Same longstanding items as before: no E2E harness, test account or staging env; the reminder dispatcher's 100-row backlog cap; the reminder Time field vs the daily cron; the upload-cap TOCTOU race; onboarding steps 3–4; Stripe `past_due`; leaked-password protection; the audit-log cursor; unsubscribe-on-GET; comma-containing clause categories; reminder edit length limits vs AI suggestions; the analyze route's `maxDuration`.

### PR/Branch
- Branch: `claude/web-stabilization` (PR #113)

## 2026-12-10

### Quality Gates
- `main` (`8de92f0`) is unchanged since the last run.
- This branch: Build pass · Typecheck pass · Lint pass · Unit tests pass (737/737, 124 files) · E2E: none configured
- Vercel production runtime errors, last 7 days: none.
- Browser pass (`next start`, no Supabase env so demo data, 375px, light and dark): `/dashboard/reminders` renders with no horizontal overflow and no page errors. The edit modal opens from "Edit timing" and closes on Escape.

### Issues Found
- **P3:** The reminder edit modal showed an error before the user had saved anything. Both the Reminders page and a document's Reminders section pass the hook's shared `error` into the modal. After an approve or ignore failed in the list (for example "This reminder changed since you opened it"), opening Edit on any reminder showed that old message inside the modal, as if the edit itself had failed. Reproduced with a component test before the fix.
- Reviewed with no defect found: reminder approve (owner check, past-date guard, status re-check in the write), billing checkout and portal (auth, no secret values logged), document export (owner check, quota gate). The PDF export renders non-Latin text without throwing.

### Fixes Completed
- `src/components/dashboard/reminders/reminder-edit-modal.tsx`: the parent error is shown only after this modal has tried to save. The flag resets each time a reminder opens. Local validation messages and save errors still show as before.

### Tests Added/Changed
- `src/components/dashboard/reminders/reminder-edit-modal.test.tsx`: 2 new cases. A list error passed in at open is not shown (fails against the old code), and a save error is shown after a failed save.

### Remaining Concerns
- Still waiting on the owner: the 4.5 MB Vercel body cap vs the stated 25 MB upload limit (see 2026-11-30), and the Resend webhook event subscription and hard-bounce cleanup (see 2026-12-05).
- Same longstanding items as before: no E2E harness, test account or staging env; the reminder dispatcher's 100-row backlog cap; the reminder Time field vs the daily cron; the upload-cap TOCTOU race; onboarding steps 3–4; Stripe `past_due`; leaked-password protection; the audit-log cursor; unsubscribe-on-GET; comma-containing clause categories; reminder edit length limits vs AI suggestions; the analyze route's `maxDuration`.

### PR/Branch
- Branch: `claude/web-stabilization` (PR #113)

## 2026-12-11

### Quality Gates
- `main` (`8de92f0`) is unchanged since the last run.
- This branch: Build pass · Typecheck pass · Lint pass · Unit tests pass (740/740, 124 files) · E2E: none configured
- No browser pass this run. There is no Supabase env in this container, so the Settings page runs in mock mode, where Save and Delete are turned off. The fix is covered by page-level tests that make `fetch` reject.

### Issues Found
- **P2:** On `/dashboard/settings`, three actions had no handling for a network failure (`fetch` rejecting, for example offline or a dropped connection):
  - Save profile stayed on "Saving..." with the button disabled, and the unsaved name stayed on screen as if it had been saved.
  - The delete-account dialog stayed on "Deleting...". While deleting, Close, Escape and the backdrop are all disabled, so the dialog could not be closed without reloading the page.
  - Upgrade to Pro and Manage subscription stayed on "Opening..." and disabled.
  Reproduced with page tests before the fix. Notification preferences on the same page already handled this.
- Reviewed with no defect found: the sign-in `next` redirect guard and the OAuth callback, the middleware's dashboard and onboarding gates, the password reset card, `PATCH`/`DELETE /api/profile` (owner-scoped, the subscription is canceled before the account is removed), the upload route's validation, the clause library search escaping, and the audit log route.

### Fixes Completed
- `src/app/dashboard/settings/page.tsx`: each of the three handlers now catches a rejected `fetch`. Save profile restores the previous name and shows an error. The delete dialog shows an error and can be closed or retried. The billing buttons re-enable and show an error. Server error handling is unchanged.

### Tests Added/Changed
- `src/app/dashboard/settings/__tests__/page.test.tsx`: 3 new cases (profile save, account delete, checkout), each with `fetch` rejecting. All 3 fail against the old page.

### Remaining Concerns
- Still waiting on the owner: the 4.5 MB Vercel body cap vs the stated 25 MB upload limit (see 2026-11-30), and the Resend webhook event subscription and hard-bounce cleanup (see 2026-12-05).
- Same longstanding items as before: no E2E harness, test account or staging env; the reminder dispatcher's 100-row backlog cap; the reminder Time field vs the daily cron; the upload-cap TOCTOU race; onboarding steps 3–4; Stripe `past_due`; leaked-password protection; the audit-log cursor; unsubscribe-on-GET; comma-containing clause categories; reminder edit length limits vs AI suggestions; the analyze route's `maxDuration`.

### PR/Branch
- Branch: `claude/web-stabilization` (PR #113)

## 2026-12-12

### Quality Gates
- `main` (`8de92f0`) is unchanged since the last run.
- This branch: Build pass · Typecheck pass · Lint pass · Unit tests pass (746/746, 127 files) · E2E: none configured
- Browser check (`next start`, no Supabase env, 375px, light and dark): on `/upgrade`, with the checkout request forced to fail at the network level, the error shows and the button re-enables. No page errors and no horizontal overflow.

### Issues Found
- **P2:** A sweep of client components for `fetch` calls with no network-failure handling (the same kind of bug fixed in Settings on 2026-12-11) found three more:
  - `/upgrade` "Upgrade with Stripe" and the Insights page's "Upgrade to Pro" card stayed on "Opening checkout..." and disabled when `fetch` rejected. The only way to retry was to reload the page.
  - The empty-state "Try with sample data" button stayed on "Reading three sample contracts..." and disabled in the same case.
- **P3:** Renaming a document from its title failed silently when the request didn't reach the server: no message, and an unhandled promise rejection.
- Reviewed with no defect found: the other client `fetch` callers (delete document, export, share dialog, analysis retry, welcome link, notification preferences), the reanalyze route, and share create/list/revoke (owner-scoped, Pro-gated).

### Fixes Completed
- `src/app/upgrade/page.tsx`, `src/components/dashboard/insights-upgrade-card.tsx`: a rejected checkout `fetch` now shows an error and re-enables the button.
- `src/components/dashboard/empty-states/portfolio-empty.tsx`: a rejected seed `fetch` now shows an error and re-enables the button.
- `src/components/dashboard/document-actions/rename-title.tsx`: a rejected rename `fetch` now shows an error toast and leaves the field open so the user can retry.
- Server behavior is unchanged.

### Tests Added/Changed
- New `src/app/upgrade/__tests__/page.test.tsx` (2 cases), `src/components/dashboard/__tests__/insights-upgrade-card.test.tsx` (1) and `src/components/dashboard/empty-states/__tests__/portfolio-empty.test.tsx` (2). One new case in `rename-title.test.tsx`. The 4 network-failure cases all fail against the old components.

### Remaining Concerns
- Minor and not fixed: the share routes' owner lookup returns 404 instead of 500 on a database error. Nothing leaks across users.
- Still waiting on the owner: the 4.5 MB Vercel body cap vs the stated 25 MB upload limit (see 2026-11-30), and the Resend webhook subscription and hard-bounce cleanup (see 2026-12-05).
- Same longstanding items as before: no E2E harness, test account or staging env, and the other items listed on 2026-12-11.

### PR/Branch
- Branch: `claude/web-stabilization` (PR #113)

## 2026-12-13

### Quality Gates
- `main` (`8de92f0`) is unchanged since the last run.
- This branch: Build pass · Typecheck pass · Lint pass · Unit tests pass (754/754, 128 files) · E2E: none configured
- Browser pass (`next start`, no Supabase env so demo data, 375px, light and dark): asked a question on a document's Ask tab. The streamed answer completes with no error shown, no page errors and no horizontal overflow.

### Issues Found
- **P3:** Document Ask and Portfolio Ask handled a failed streamed answer badly:
  - When the server sent an error before any text, or the connection dropped mid-stream, an empty "Clausly" reply stayed in the thread. It could show source excerpts with no answer, as if they were the answer.
  - When the stream closed without its final `done` frame (for example the function hit its time limit), the partial text was shown as a finished answer with no error. The question count also wasn't updated.
  Reproduced with component tests before the fix.
- Reviewed with no defect found: the suggested-questions route (lock, cache, quota gate) and its capped client polling, the conversations list route, the clause library route, the QA quota count (failed attempts are excluded).
- P3, not fixed: when a streamed answer fails on the server, the user's question is already saved, so reopening that conversation shows a question with no reply. Changing this means deciding whether to delete or mark the message, so it's left for review.
- P4, not fixed: the clause library returns the raw database error (500) for a malformed `documentId`. Owner-scoped, nothing leaks.

### Fixes Completed
- `src/components/dashboard/document-view.tsx`, `src/components/dashboard/portfolio-ask.tsx`: on an error frame, a network failure, a missing body, or a stream that ends without `done`, the empty reply is removed. Partial text the user already saw stays. A stream that ends without `done` and without an error now says "The answer was cut off before it finished. Try again." Server behavior is unchanged.

### Tests Added/Changed
- New `src/components/dashboard/__tests__/ask-stream-failures.test.tsx` (8 cases, run for both panels): error frame before text, mid-stream network failure, stream ending without `done`, and a normal completed answer. The 6 failure cases fail against the old components.

### Remaining Concerns
- Still waiting on the owner: the 4.5 MB Vercel body cap vs the stated 25 MB upload limit (see 2026-11-30), and the Resend webhook subscription and hard-bounce cleanup (see 2026-12-05).
- Same longstanding items as before: no E2E harness, test account or staging env, and the other items listed on 2026-12-11.

### PR/Branch
- Branch: `claude/web-stabilization` (PR #113)

## 2026-12-14

### Quality Gates
- `main` (`8de92f0`) is unchanged since the last run.
- This branch: Build pass · Typecheck pass · Lint pass · Unit tests pass (760/760, 128 files) · E2E: none configured
- Vercel production runtime errors, last 7 days: none.
- Browser check (`next start`, no Supabase env so demo data, 375px, light and dark): `/dashboard/compare` renders the aligned pair with no page errors and no horizontal overflow.

### Issues Found
- **P3:** Compare ran on documents whose analysis was pending, running or failed. The picker lists every document, so this was easy to hit right after an upload. Such a document has no clauses, so every clause on the other side showed as "Not present in A/B", which reads like a real difference. It also used one of the day's questions. When neither side had clauses, the page said "No differences in the loaded clause pairs.", which suggests the contracts match. Reproduced with route and component tests before the fix.
- Reviewed with no defect found: compare ownership checks (both documents and clauses are owner-scoped), the quota gate, and usage recording only on success.
- P4, not fixed: an embedding provider error during compare throws out of the route as a bare 500. The page still shows "Comparison could not be loaded." and no question is spent.

### Fixes Completed
- `src/app/api/compare/route.ts`: if either document isn't `ready`, the route returns 409 (`DOCUMENT_NOT_READY`) naming the document, before any embedding or usage row. A failed document's message says to re-run the analysis. `status` is read but not added to the response.
- `src/components/dashboard/compare/compare-view.tsx`: with zero pairs the page says "Neither contract has extracted clauses to compare." instead of "No differences".

### Tests Added/Changed
- `src/app/api/compare/__tests__/route.test.ts`: 409 for `pending`, `analyzing` and `failed` with no usage row (all 3 fail against the old route), and `status` kept out of the payload.
- `src/components/dashboard/compare/__tests__/compare-ui.test.tsx`: the zero-pairs empty state (fails against the old view) and the server's not-ready message.

### Remaining Concerns
- Still waiting on the owner: the 4.5 MB Vercel body cap vs the stated 25 MB upload limit (see 2026-11-30), and the Resend webhook subscription and hard-bounce cleanup (see 2026-12-05).
- Same longstanding items as before: no E2E harness, test account or staging env, and the other items listed on 2026-12-11.

### PR/Branch
- Branch: `claude/web-stabilization` (PR #113)

## 2026-12-14 (owner request: upload limit)

- Lowered the stated and enforced upload limit from 25 MB to 4 MB (`src/lib/upload/limits.ts`). Vercel rejects request bodies over 4.5 MB, so larger files could never upload. Temporary until uploads go straight to storage. The storage bucket limit and migrations are unchanged.

## 2026-12-16

### Quality Gates
- `main` (`6ce7502`, #113 and #114 merged): Build pass · Typecheck pass · Lint pass · Unit tests pass (760/760, 128 files) · E2E: none configured. CI on `main` green.
- This branch: same gates pass (761/761, 129 files). `next build` route table is identical to `main`'s.
- Vercel production runtime errors, last 7 days: one group, "Failed to find Server Action" on `/` (6 events, 1 user, 2026-12-16 01:22 UTC). That is a browser tab left open across a deploy, not a code defect.

### Issues Found
- No new P0–P2.
- Reviewed #114 (4 MB upload limit): the route, upload modal, welcome page and empty state all read `src/lib/upload/limits.ts`; no 25 MB left in `src/`. Pasted text (250,000 chars) stays under the body cap.
- P4, not fixed: the upload modal has no client-side size check, so a file over 4 MB is sent in full before the server (or Vercel's 413) rejects it. The error shown is correct.
- P4: the mobile docs still said 25 MB. Corrected here.

### Fixes Completed
- None to web behavior.

### Tests Added/Changed
- `packages/shared/src/__tests__/index.test.ts` (scaffold smoke test).

### Remaining Concerns
- Still waiting on the owner: the Resend webhook subscription and hard-bounce cleanup (see 2026-12-05); a staging test account for E2E (S06).

### PR/Branch
- Branch: `claude/upbeat-newton-rz0agb` (iOS step S03, PR #115)

## 2026-12-17

### Quality Gates
- `main` (`6ce7502`) is unchanged since the last run. CI on `main` green.
- This branch: Build pass · Typecheck pass · Lint pass · Unit tests pass (web 760/760, 128 files; shared package 1/1 plus its own typecheck) · E2E: none configured.
- Vercel production runtime errors, last 48 h: only the known "Failed to find Server Action" group on `/` (6 events, 1 user, 2026-12-16 01:22 UTC, a tab open across a deploy). Nothing new.

### Issues Found
- No new P0–P2 on web.
- From review of #115: a vitest cache file under `packages/shared/node_modules/` was committed, because `.gitignore` only ignored the root `node_modules`. Every test run dirtied the tree.
- From review of #115: the shared package's "no DOM/Node types" rule was not enforced in CI (root `tsc` uses the web `dom` lib and root vitest ran the package test in jsdom).
- Still P4, not fixed: the upload modal has no client-side size check (see 2026-12-16).

### Fixes Completed
- `.gitignore`: `node_modules/` at any depth; cache file removed from the index.
- `package.json` `test`: `vitest run`, then the shared package's typecheck and tests. `vitest.config.ts` excludes `packages/**` so the package runs only under its own node config. Confirmed that adding `document.title` to shared code makes `npm test` fail.

### Tests Added/Changed
- No new tests; the existing shared smoke test now runs in the node environment.

### Remaining Concerns
- Still waiting on the owner: merge of #115, the Resend webhook subscription and hard-bounce cleanup (see 2026-12-05), and a staging test account for E2E (S06).

### PR/Branch
- Branch: `claude/upbeat-newton-rz0agb` (PR #115, review fixes)

## 2026-12-18

### Quality Gates
- `main` (`bf10f15`, #115 merged): Build pass · Typecheck pass · Lint pass · Unit tests pass (web 760/760, shared 1/1) · E2E: none configured.
- This branch: Build pass · Typecheck pass · Lint pass · Unit tests pass (web 752/752, shared 11/11 plus its own typecheck; the 10 schema tests moved from web to shared, 2 contract tests added).
- Vercel production runtime errors, last 48 h: none.

### Issues Found
- No new P0–P3 on web.
- Still P4, not fixed: the upload modal has no client-side size check before sending (the server and 413 paths already show a clear message).

### Fixes Completed
- iOS S04: the zod request schemas (`src/lib/validation/schemas.ts`) and the Supabase `Database` types (`src/lib/supabase/types.ts`) now live in `packages/shared` (`src/schemas.ts`, `src/database.ts`). The web files re-export them, so existing imports are unchanged. `reminderOffsetSchema` is defined once in shared (it was duplicated between the validation and AI schemas). `next.config.ts` adds `transpilePackages: ["@clausly/shared"]` because the package ships TypeScript source.
- No behavior change: the same schema objects validate the same requests.

### Tests Added/Changed
- `packages/shared/src/__tests__/schemas.test.ts` (moved from web; now runs in the node environment).
- `src/lib/validation/__tests__/shared-contract.test.ts`: the web validation module and the AI schema use the exact shared schema objects, and every shared schema is re-exported.

### Remaining Concerns
- Still waiting on the owner: the Resend webhook subscription and hard-bounce cleanup (see 2026-12-05), and a staging environment plus disposable test account for E2E (S06).

### PR/Branch
- Branch: `claude/upbeat-newton-2pvd4t` (iOS step S04, PR #116)

## 2026-12-19

### Quality Gates
- Branch `claude/upbeat-newton-2pvd4t` (PR #116): clean `npm ci`, Lint pass · Typecheck pass · Unit tests pass (web 749/749, shared 15/15 plus its own typecheck) · Build pass (63/63 pages).

### Issues Found
- **P2 (found in review of #116, fixed before merge):** the shared package exported `reminderPatchSchema` (camelCase fields plus `status`), but `PATCH /api/reminders/[id]` actually validates with `reminderPatchLifecycleSchema` from `src/lib/reminders/validation.ts` (snake_case `fire_on` / `reminder_time`, no `status`). The two give opposite results for the same payload. Web behavior was unaffected (no route used the legacy schema), but a mobile client built against the shared export (S05) would have sent payloads the route rejects.

### Fixes Completed
- The route's reminder schemas (`reminderListQuerySchema`, `reminderPatchLifecycleSchema`, `reminderApproveSchema`, status enums, `toDbStatus`) moved into `packages/shared/src/reminders.ts`. `src/lib/reminders/validation.ts` re-exports them, so the routes are unchanged.
- The unused `reminderPatchSchema` is removed from shared and from the web re-export.
- Root `package.json` declares `@clausly/shared` as a dependency (the workspace link was implicit).

### Tests Added/Changed
- `PATCH /api/reminders/[id]` route test: `{fire_on, reminder_time}` is accepted; `{status}`, camelCase `fireOn`, an empty body and an invalid time are rejected with 400.
- The reminder validation tests moved to the shared package. The contract test checks that the routes' reminder schemas are the shared objects, and that the legacy schema is gone.

### Remaining Concerns
- CI does not run `npm run build`; the Vercel preview is the only build signal on PRs. Worth a separate, clearly labeled workflow PR.

### PR/Branch
- Branch: `claude/upbeat-newton-2pvd4t` (iOS step S04, PR #116, review fix)

## 2026-12-19 (S05)

### Quality Gates
- `main` (`57c6364`, #116 merged): CI green.
- This branch: Lint pass · Typecheck pass · Unit tests pass (web 757/757, shared 26/26 plus its own typecheck) · Build pass (64/64 pages; new `/api/client-config`).

### Issues Found
- No new P0–P3 on web.

### Fixes Completed
- iOS S05: `packages/shared` gains the `X-Clausly-Client` header helpers, version comparison, the `GET /api/client-config` response schema, the API error body schema and a typed API client (`createApiClient`: bearer token, client header, `ApiError` with status/code/issues, response validation).
- New public route `GET /api/client-config` returns `{ minSupportedVersion, client, upgradeRequired }`, with `Cache-Control: no-store`. It needs no auth and returns no user data. The minimum is `0.0.0` (`src/lib/client/version-policy.ts`), so no client is blocked.
- No existing route changes behavior.

### Tests Added/Changed
- Shared: header parsing, version comparison, response schemas, and the API client (headers, auth, errors, non-JSON bodies, schema mismatches, path guard, id encoding).
- Web: `/api/client-config` route test; a contract test runs the shared client against the real reminder PATCH/approve and client-config handlers (valid edit, 400 with issues, 409 `REMINDER_PAST`, approval).

### Remaining Concerns
- The API client does not yet cover multipart upload (S13).
- CI still does not run `npm run build`; the Vercel preview is the build signal.

### PR/Branch
- Branch: `claude/upbeat-newton-2pvd4t` (iOS step S05, PR #118)

## 2026-12-20 (S07)

### Quality Gates
- `main` (`e7a8375`, #118 merged): CI green. No Vercel runtime errors in the last 48 h.
- This branch: Lint pass · Typecheck pass · Unit tests pass (web 757/757, shared 26/26 plus its own typecheck) · Build pass.
- Mobile (new): `npm ci`, `npm run lint`, `npm run typecheck`, `npm test` (jest-expo, 2/2) pass inside `mobile/`.

### Issues Found
- No new P0–P3 on web. Supabase security advisors unchanged from earlier entries (leaked-password protection off, `vector` in `public`, `delete_account` callable by `authenticated`, which is intentional and guarded by `auth.uid()`).

### Fixes Completed
- iOS S07: Expo SDK 58 + TypeScript app in `mobile/` with its own `package.json` and lockfile (not an npm workspace). A placeholder screen shows the app name and the same legal-information notice as the web footer. jest-expo with React Native Testing Library; ESLint via `eslint-config-expo`.
- CI: a new job, "Mobile lint, typecheck, and test", runs in `mobile/`. The web job "Lint, typecheck, and test" is unchanged.
- No web code changes behavior.

### Tests Added/Changed
- `mobile/__tests__/App.test.tsx`: the app name renders as a header and the legal-information notice is visible.

### Remaining Concerns
- `npm audit --omit=dev` in `mobile/` reports 3 moderate findings in Expo's transitive dependencies; they follow the Expo SDK and are not fixable without an SDK bump.
- No bundle id or EAS config yet (owner action 2, S24). `npx expo install` cannot reach `api.expo.dev` from the routine's sandbox, so versions were pinned from Expo's `bundledNativeModules.json` instead.
- CI still does not run `npm run build`; the Vercel preview is the build signal.

### PR/Branch
- Branch: `claude/upbeat-newton-lhnu9g` (iOS step S07, PR #119)

## 2026-12-21 (middleware location)

### Quality Gates
- `main` (`0f09b51`, #119 merged): web Lint pass · Typecheck pass · Unit tests pass (757 + shared 26) · Build pass. Mobile lint/typecheck/test pass (2/2). No Vercel runtime errors in the last 48 h.
- This branch: Lint pass · Typecheck pass · Unit tests pass (web 759/759, shared 26/26) · Build pass, and the build output now lists `ƒ Middleware`.

### Issues Found
- **P1:** `middleware.ts` sat at the repo root while the app lives in `src/app`. Next.js only compiles middleware next to the app directory, so the production build had an empty `middleware-manifest.json`: signed-out visits to `/dashboard/*` were not redirected to `/login`, the onboarding redirect to `/dashboard/welcome` never ran, misplaced OAuth `?code=` values were not forwarded to `/auth/callback`, and Supabase session cookies were not refreshed by middleware. Data stayed protected by RLS and the API routes' own auth checks. Found through the staging smoke work on #117.
- Supabase security advisors unchanged (leaked-password protection off, `vector` in `public`, `delete_account` callable by `authenticated`, guarded by `auth.uid()`).

### Fixes Completed
- Moved `middleware.ts` to `src/middleware.ts` with no code changes. The same move is in draft #117, so the two do not conflict.

### Tests Added/Changed
- `src/__tests__/middleware-location.test.ts`: middleware lives in `src/` beside `src/app`, with no root-level copy.
- `src/__tests__/middleware.test.ts`: import path updated.

### Remaining Concerns
- CI does not run `npm run build`, which is where this would have shown up; the Vercel preview's build output (`ƒ Middleware`) is the signal.
- iOS S08 is held this run: a P1 web fix comes first, per the routine.

### PR/Branch
- Branch: `claude/upbeat-newton-mw500q`

## 2026-12-22 (middleware redirect tests)

### Quality Gates
- `main` (`0f09b51`): web Lint pass · Typecheck pass · Unit tests pass (757 + shared 26) · Build pass, still with an empty middleware manifest until #120 merges. Mobile lint/typecheck/test pass (2/2). No Vercel runtime errors in the last 48 h.
- This branch: Lint pass · Typecheck pass · Unit tests pass (web 764/764, shared 26/26) · Build pass and lists `ƒ Middleware`. Mobile gates pass.

### Issues Found
- The P1 from 2026-12-21 stays open on `main` until #120 merges.
- Review of #120: the two redirects that go live with the move (signed-out `/dashboard` to `/login`, and onboarding to `/dashboard/welcome`) had no unit tests.
- P3, not fixed here: the onboarding redirect drops the original destination, treats a failed profile read as "not onboarded", and does not carry refreshed session cookies onto the redirect response.
- Supabase security advisors unchanged.

### Fixes Completed
- None in runtime code; `src/middleware.ts` is unchanged since the review.

### Tests Added/Changed
- `src/__tests__/middleware.test.ts`: signed-out dashboard visits go to login with the destination in `next`; public pages are not redirected; users who have not onboarded go to the welcome page; the welcome page does not loop; onboarded users pass through. The file now runs in the node environment, because jsdom's `Headers` is rejected by `NextResponse.next`.

### Remaining Concerns
- `users.onboarded_at` was added without a backfill, so existing users who never clicked through the welcome page will see it once after #120 merges.
- The full staging smoke (#117) has not run end to end, so the redirects are verified by unit tests and build output only.
- iOS S08 stays held while the P1 is open.

### PR/Branch
- Branch: `claude/upbeat-newton-mw500q` (PR #120, review follow-up)

## 2026-12-24 (S12, empty Clauses tab)

### Quality Gates
- `main` (`d99e45f`, #123 merged): CI green. Lint pass · Typecheck pass · Unit tests pass (web 764/764, shared 26/26) · Build pass. Mobile lint/typecheck/test pass (94/94). No Vercel runtime errors in the last 48 h.
- This branch: Lint pass · Typecheck pass · Unit tests pass (web 766/766, shared 26/26) · Build pass. Mobile lint/typecheck/test pass (116/116).

### Issues Found
- **P2:** on the web document page, opening the Clauses tab of a ready contract with no extracted clauses threw a `TypeError` (`ClausesPanel` read `clauses[0].category`). The analysis schema allows an empty clause list, so the state is reachable.
- Supabase security advisors unchanged (leaked-password protection off, `vector` in `public`, `delete_account` callable by `authenticated`, guarded by `auth.uid()`).

### Fixes Completed
- `ClausesPanel` shows an empty state when there are no clauses.
- iOS S12: read-only document detail, opened from the Documents list. Reads `documents` and `clauses` under RLS with the user's session. The detail is kept in memory only, never in the offline cache.

### Tests Added/Changed
- `src/components/dashboard/__tests__/document-view-clauses.test.tsx`: the empty state (fails without the fix) and the fallback to the first clause.
- Mobile: `documentDetail.test.tsx` (screen states, clause expansion, no contract text on disk, cleared on sign-out) and `documentDetailData.test.ts` (mapping, dates, failure titles matching the web, queries).

### Remaining Concerns
- S12 is checked with unit tests and a web export against stubbed data; the simulator and real staging data are still to be checked.
- Re-analyze is not in the app yet; a failed contract points to the web.
- The P3 middleware items from 2026-12-22 are still open.

### PR/Branch
- Branch: `claude/upbeat-newton-nmm6t8` (iOS step S12, PR #125)

## 2026-12-25 (session refresh in middleware)

### Quality Gates
- `main` (`85239c0`): CI green, production deployment ready. Lint pass · Typecheck pass · Unit tests pass (web 766/766, shared 26/26) · Build pass. Mobile lint/typecheck/test pass (116/116). No Vercel runtime errors in the last 48 h.
- This branch: Lint pass · Typecheck pass · Unit tests pass (web 769/769, shared 26/26) · Build pass.

### Issues Found
- **P1:** `src/middleware.ts` rebuilt its response for every cookie Supabase asked it to set, so only the last one reached the browser. A session too large for one cookie is split into chunks; after a token refresh the browser kept a mix of old and new chunks, which cannot be read, and the user was signed out. Smaller, single-cookie sessions are not affected by this part. The code is old but only started running with #120.
- The dashboard redirects dropped refreshed session cookies entirely (part of the P3 noted on 2026-12-22), and responses setting session cookies lacked the no-store headers `@supabase/ssr` asks for.
- Supabase security advisors unchanged.

### Fixes Completed
- Middleware sets all session cookies on one response, copies them onto its redirects, and applies the no-store headers to both.

### Tests Added/Changed
- `src/__tests__/middleware-session-refresh.test.ts`: refreshes a chunked session through the real `@supabase/ssr` client with stubbed network calls. All three tests fail without the fix.

### Remaining Concerns
- Found by code review and reproduced in tests; not observed in production logs, and how many sessions are large enough to be split is unknown.
- Still open (P3): the onboarding redirect drops the original destination and treats a failed profile read as "not onboarded".
- No iOS step this run: a P1 web fix comes first, and mobile PRs #129, #130 and #131 are already over the limit of two.

### PR/Branch
- Branch: `claude/upbeat-newton-y27qe6`

## 2026-12-26 (new users stuck on the welcome page)

### Quality Gates
- `main` (`b66d757`): CI green, production deployment ready. Lint pass · Typecheck pass · Unit tests pass (web 769/769, shared 26/26) · Build pass. Mobile lint/typecheck/test pass (121/121). No Vercel runtime errors in the last 48 h.
- This branch: Lint pass · Typecheck pass · Unit tests pass (web 775/775, shared 26/26) · Build pass.

### Issues Found
- **P1:** since the middleware started running (#120), users who have not onboarded could not leave `/dashboard/welcome` by two of its three buttons. "Skip the tour" never recorded onboarding, so the middleware sent them back. "Take me to the dashboard" recorded it, but the client-side navigation replayed a redirect the sidebar had already prefetched, leaving the button on "Saving..." until a reload. A failed save had the same effect, with no message.
- The middleware treated a failed profile read as "not onboarded" (P3 from 2026-12-22).
- Supabase security advisors unchanged.

### Fixes Completed
- All three buttons save onboarding first, then leave with a full page load. A failed save shows a message and re-enables the button.
- A failed profile read no longer redirects to the welcome page.

### Tests Added/Changed
- `src/app/dashboard/welcome/__tests__/page.test.tsx` (all five tests fail without the fix) and one case in `src/__tests__/middleware.test.ts`.
- Reproduced, and the fix checked, in Chromium against a production build with a stubbed Supabase server.

### Remaining Concerns
- Not checked against real staging data.
- Still open (P3): the onboarding redirect drops the original destination.
- No iOS step this run: a P1 web fix comes first, and more than two mobile PRs are open. Review notes on S13 (#129) were addressed on its branch.

### PR/Branch
- Branch: `claude/upbeat-newton-buu2ma`

## 2026-12-27 (welcome page follow-up)

### Quality Gates
- `main` (`b66d757`): CI green, production deployment ready. Lint pass · Typecheck pass · Unit tests pass (web 769/769, shared 26/26) · Build pass. Mobile lint/typecheck/test pass (121/121). No Vercel runtime errors in the last 48 h.
- This branch: Lint pass · Typecheck pass · Unit tests pass (web 776/776, shared 26/26) · Build pass.

### Issues Found
- No new P0/P1. The welcome page P1 from 2026-12-26 is still live until #133 is merged.
- P4, from the review of #133: a welcome page restored from the browser's back/forward cache could keep its button disabled on "Saving...".

### Fixes Completed
- The welcome buttons reset when the browser restores the page.

### Tests Added/Changed
- One case in `src/app/dashboard/welcome/__tests__/page.test.tsx` (fails without the fix).

### Remaining Concerns
- No iOS step this run: the P1 above is not merged, and more than two mobile PRs are open. The remaining review note on S13 (#129) was addressed on its branch.

### PR/Branch
- Branch: `claude/upbeat-newton-buu2ma` (#133)

## 2026-12-28 (analysis results saved in the wrong order)

`persistAnalysis` marked a document ready before saving clauses, dates, and
reminders. A client could refresh before those writes completed, or a stopped
worker could leave a ready document with missing results. Publish ready after
the related writes so the recovery sweep can still pick up interrupted runs.

DOCX and image filenames now count as default titles, like PDF filenames.
Pasted text keeps the title the user entered. Tests cover write ordering and
file-derived titles. The web test setup also unmounts rendered components to
prevent React work from outliving jsdom.

This change does not repair existing incomplete results or make child-row
writes transactional. Live staging verification remains separate from CI.

Branch: `claude/upbeat-newton-snjdww` (#134).

## 2026-12-29 (iOS: reminders)

### Quality Gates
- `main` (`ded5d3d`): CI green, production deployment ready. Lint pass · Typecheck pass · Unit tests pass (web 786/786, shared 26/26) · Build pass. Mobile lint/typecheck/test pass (147/147). No Vercel runtime errors in the last 48 h.

### Issues Found
- No new web defects in the changes merged since 2026-12-27. Supabase security advisors unchanged.

### Changes
- The iOS Reminders tab lists suggested, approved and sent reminders (read under RLS) and approves, edits and ignores them through the existing API routes. A date that has passed cannot be approved until it is edited, using the same UTC day as the API.
- The shared API client gained `dismissReminder`. No web behavior, migration or configuration change.
- Reminders are kept in memory only and dropped on sign-out.

### Tests Added/Changed
- Mobile `reminders.test.tsx` and `remindersData.test.ts`; one case in the web's `api-client-contract.test.ts` runs the ignore call against the real route.

### Remaining Concerns
- Not run on a simulator or against staging. The date picker is native and new to the app, so it needs a look on a device.
- The web's reminder time field is not offered on iOS, because delivery ignores it (daily cron, S19).

### PR/Branch
- Branch: `claude/upbeat-newton-wlr4td` (#136)

## 2026-12-30 (iOS: confirm before ignoring a reminder)

### Quality Gates
- `main` (`ded5d3d`): CI green. Lint pass · Typecheck pass · Unit tests pass (web 786/786, shared 26/26) · Build pass. Mobile lint/typecheck/test pass (147/147). No Vercel runtime errors in the last 48 h.

### Issues Found
- No new web defects in the changes merged since 2026-12-25. Supabase security advisors: three warnings, none new.
- P3, from the review of #136: one tap on Ignore, right beside Edit, removed a reminder for good.

### Fixes Completed
- The iOS app asks before ignoring a reminder. The web is unchanged.

### Tests Added/Changed
- The ignore case in mobile `reminders.test.tsx` now checks that nothing is sent until the user confirms (fails without the fix).

### Remaining Concerns
- No new iOS step: S14 (#135) and S15 (#136) are open, which is the limit of two mobile PRs.

### PR/Branch
- Branch: `claude/upbeat-newton-wlr4td` (#136)
