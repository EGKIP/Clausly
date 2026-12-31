# iOS Progress Tracker

The daily routine ([`ROUTINE.md`](ROUTINE.md)) reads this file, does **exactly one**
step per run, and updates it. Humans may edit it too (reorder, add, mark owner steps done).

**Status values:** `todo` · `in-review` (PR open) · `merged` · `blocked-owner` (needs the owner, see *Owner actions*) · `blocked-decision` (needs an answer on the PLAN §3 board) · `done-owner`
**Dependency rule:** a step is eligible only when every step in *Needs* is `merged` / `done-owner`. If nothing is eligible, the run does the web review only and emails "waiting on <PR/owner>".
**Limit:** at most 2 mobile PRs open at once.

## Current focus
Phase C — core journey. Phase A is merged. Phase B is merged except S10, which is blocked on owner Apple/Google config. S11 (documents list) merged; S12 (document detail) merged; S13 (upload) in review.

## Steps

### Phase A — Foundation
| ID | Step | Needs | Who | Status |
|---|---|---|---|---|
| S00 | Plan, ADRs, track briefs | — | agent | merged (#98) |
| S01 | Bearer-token auth on server Supabase client (ADR-0003) | S00 | agent | merged (#99) |
| S02 | Repo organization: CLAUDE.md, README, docs index, config excludes for `mobile/`, PR template, CODEOWNERS, this tracker + routine | S00 | agent | merged (#99) |
| S03 | `packages/shared` scaffold + npm workspaces (web stays at repo root); CI builds/tests it; web output unchanged | S02 | agent | merged (#115) |
| S04 | Move zod schemas + DB types into `packages/shared`; web imports them | S03 | agent | merged (#116) |
| S05 | Typed API client in shared (auth injection, error shape); `X-Clausly-Client` header; `GET /api/client-config` (`minSupportedVersion`) with tests | S04, S01 | agent | merged (#118) |
| S06 | Web Playwright smoke for the core journey (sign in → upload → analysis → approve reminder → sign out) as the parity oracle | S02 | agent + owner (test account/env) | merged (#117) |

### Phase B — App skeleton
| ID | Step | Needs | Who | Status |
|---|---|---|---|---|
| S07 | Expo + TypeScript scaffold in `mobile/`; jest-expo; lint; separate CI job (web job untouched) | S05 | agent | merged (#119) |
| S08 | Design tokens mapped from web + navigation shell (tabs: Documents, Reminders, Settings) | S07 | agent | merged (#121) |
| S09 | Email/password sign-in with Supabase; tokens in secure storage; session restore; sign-out | S08, S01 | agent | merged (#122) |
| S10 | Sign in with Apple + Google (PKCE deep link) | S09 | agent + owner (Apple/Google config) | blocked-owner |

### Phase C — Core journey
| ID | Step | Needs | Who | Status |
|---|---|---|---|---|
| S11 | Documents list (RLS read, persisted read cache, empty/error/loading states) | S09 | agent | merged (#123) |
| S12 | Document detail: summary, clauses, dates, risk, source references, failed-analysis state | S11 | agent | merged (#125) |
| S13 | Upload via document picker (4 MB cap per `src/lib/upload/limits.ts`, progress, errors) calling `/api/upload` | S11, S05 | agent | in-review (#129) |
| S14 | Processing status via Realtime on `documents.status` | S13 | agent | in-review (CLA-10) |
| S15 | Reminders: list, review/edit, approve/reject (409 `REMINDER_PAST` handled like web) | S12 | agent | todo |
| S16 | Settings: profile, notification prefs, in-app account deletion, legal-information disclaimer | S09 | agent | in-review (#130, partial: no account deletion) |
| S17 | Share-sheet "Open in Clausly" (needs a dev build) | S13 | agent + owner | todo |

### Phase D — Notifications, billing, hardening
| ID | Step | Needs | Who | Status |
|---|---|---|---|---|
| S18 | `device_tokens` migration + RLS + register/unregister endpoints | S09 | agent (flag migration to owner) | todo |
| S19 | Push dispatcher for due reminders; decide cron cadence so `reminder_time` is honored (flag Vercel plan impact) | S18 | agent + owner (decision) | blocked-decision |
| S20 | Client push registration + local notifications | S18, S10 | agent | todo |
| S21 | Billing per ADR-0004 (default: free-tier-only first build; Pro entitlement read from `users.subscription_tier`) | S15, D4 | agent + owner (D4) | blocked-decision |
| S22 | Parity checklist `docs/mobile/PARITY.md` + accessibility pass (Dynamic Type, VoiceOver labels) | S16, S15 | agent | todo |
| S23 | Security review with a live test user: RLS cross-user checks on every table the app reads, bundle has no secrets, token storage, privacy manifest (`docs/mobile/SECURITY_REVIEW.md`) | S22 | agent + owner (test user) | todo |

### Phase E — Release (owner-heavy)
| ID | Step | Needs | Who | Status |
|---|---|---|---|---|
| S24 | EAS build config + `app.json` (bundle id, icons, privacy strings) | S23 | agent + owner (Apple/Expo accounts) | blocked-owner |
| S25 | TestFlight internal build; owner installs and tests | S24 | owner | blocked-owner |
| S26 | App Store metadata, screenshots, privacy labels, review notes (legal-information disclaimer, test account) | S25 | agent drafts, owner submits | todo |

## Owner actions (the routine emails when one of these is the next blocker)
1. Merge open PRs (the routine never merges).
2. Apple Developer Program enrollment; choose bundle id (e.g. `app.clausly.ios`) — D6.
3. Expo account + `EXPO_TOKEN` (for EAS builds); Apple Sign-In and Google iOS OAuth configuration.
4. A staging test user/environment for Playwright and the live RLS check (never use production user data).
5. Decide D4 (billing) and the reminder cron cadence (S19).

## Deferred web items (pick up when the daily review finds nothing more urgent)
- Reminder "Time" field has no effect on delivery (daily cron) — overlaps S19.
- Free-plan document cap has a check-then-act race (needs a DB-level fix).
- Stripe webhook lacks `past_due` / `invoice.payment_failed` handling (product decision).
- No Playwright/E2E harness on web — S06.

## Run log (newest last; the routine appends one line per run)
- 2026-10-05 — Plan merged (S00); bearer auth (S01) and repo organization (S02) in review together in #99.
- 2026-10-05 — #99 merged: S01 and S02 done. Next: S03 (shared package).
- 2026-12-16 — Web gates green on `main` (760 tests). S03 (`packages/shared` scaffold + npm workspaces) in review in #115. Mobile docs corrected to the 4 MB upload cap.
- 2026-12-17 — Fixed review on #115 (S03): untracked a committed vitest cache file and ignore nested `node_modules/`; root `npm test` now also runs the shared package's own typecheck and node-env tests, so CI enforces "no DOM/Node" without a workflow change. No new step: S04 waits on #115 merging.
- 2026-12-18 — #115 merged (S03). Web gates green on `main` (760 tests), no production runtime errors in 48 h. S04 in review (#116): zod schemas and `Database` types moved into `packages/shared`; web re-exports them.
- 2026-12-19 — #116 merged (S04), after a review fix that shares the reminder PATCH schema the route actually uses. S05 in review (#118): typed API client, `X-Clausly-Client` header, `GET /api/client-config`.
- 2026-12-20 — #118 merged (S05). Web gates green on `main` (757 + 26 tests), no production runtime errors in 48 h. S07 in review (#119): Expo SDK 58 + TypeScript scaffold in `mobile/` with jest-expo, ESLint and a separate `Mobile lint, typecheck, and test` CI job.
- 2026-12-21 — #119 merged (S07). P1 web fix first: `middleware.ts` was at the repo root, so Next.js never compiled it (no dashboard sign-in redirect, onboarding redirect, OAuth code forwarding or session refresh). Moved to `src/middleware.ts` with a regression test. S08 held to the next run.
- 2026-12-22 — P1 middleware fix (#120) reviewed but not merged, so S08 stays held. Added the redirect tests the review asked for on #120. Web and mobile gates green, no production runtime errors in 48 h.
- 2026-12-23 — S08 in review (branch `claude/s08-design-tokens-tabs`, coordinated on Linear CLA-2): native color/radius/spacing tokens mapped from `globals.css` with a drift test, light/dark `ThemeProvider`, Documents/Reminders/Settings tab shell. No auth or data.
- 2026-12-24 — S08 merged (#121). S09 in review (branch `claude/s09-ios-email-signin`, Linear CLA-4): Supabase email/password sign-in, Keychain (SecureStore) session persistence, restore gate, foreground-only auto-refresh, sign-out. Live staging check still pending a disposable account.
- 2026-12-24 — S09 merged (#122). S11 in review (branch `claude/s11-ios-documents-list`, Linear CLA-6): read-only Documents list via supabase-js under RLS (list columns only), loading/empty/error/stale states, pull-to-refresh, per-user offline cache cleared on sign-out. Staging session lifecycle from CLA-4 still to be confirmed.
- 2026-12-24 — S06 (#117) and S11 (#123) merged. The S06 smoke passed end to end on staging at the merged commit (Linear CLA-3); its disposable account was deleted, so owner action 4 still stands for repeat runs and the live RLS check. Web gates green on `main` (764 + 26 tests), no production runtime errors in 48 h. Fixed a web crash on the Clauses tab of a contract with no clauses. S12 in review (#125, handoff on Linear CLA-2): read-only document detail with summary, dates, clauses with source quotes, and analyzing/failed/missing/error states.
- 2026-12-24 — S13 in review (branch `claude/s13-ios-upload`, Linear CLA-8): Documents screen Upload button → system Files picker (PDF/DOCX/TXT/PNG/JPG) → multipart POST `/api/upload` via a scoped XHR transport (bearer token, X-Clausly-Client, upload progress, 4 MB pre-check, 400/401/402/413/network mapped to safe messages), list refetch on success. Needs `EXPO_PUBLIC_API_URL`; without it Upload says it is unavailable. Realtime status is S14.
- 2026-12-24 — Sign-in brand pass in review (branch `claude/ios-signin-brand`, Linear CLA-9): web logomark (react-native-svg, geometry drift-tested), Instrument Serif wordmark, a single large rolling trust quote (same copy as web, drift-tested); Reduce Motion and the keyboard pause the motion. Decluttered: no chips, no redundant subtitle. Email/password unchanged. Apple, Google and magic link stay with S10 (blocked on owner config). Web grid backdrop not yet ported.
- 2026-12-26 — Reconciled with GitHub: #125, #131 and #132 merged. Review follow-up on S13 (#129): API origin must be https (http only for this machine), size cap checked against the web's, an upload timeout no longer invites a duplicate. No new step: more than two mobile PRs are open.
- 2026-12-28 — S14 in review (branch `claude/s14-ios-live-status`, Linear CLA-10): signed-in app subscribes to Realtime changes on the user's own `documents` rows (RLS-scoped, filtered by `user_id`); a change refetches the list and that document's detail. Every (re)connect and every return to the foreground re-reads, since events sent while offline are lost. While any document is pending/analyzing the list and an open detail also poll (5 s; 60 s once it is over 10 minutes old; none when nothing is processing), because `documents` is not in the `supabase_realtime` publication in any repo migration, so pushes only arrive once the owner enables it (no migration in this PR). The unsubscribe runs on sign-out and when the signed-in user changes. Background polls do not show the pull-to-refresh spinner.
- 2026-12-31 — Review follow-up on S14 (#135): poll speed counts from the latest analysis attempt, not the upload. Web and mobile gates green. No new step: #135 (S14) and #136 (S15) are both open, which is the limit of two.
