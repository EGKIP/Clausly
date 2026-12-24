# S06 staging smoke test

Run this manually against a disposable Clausly deployment and a separate
Supabase staging project. Verify **both** the deployment's browser and server
environment point to that staging project before opting in. The browser blocks
requests outside the two configured staging origins. That cannot verify the
server-side database configuration on its own.

Prepare an email/password staging account with a confirmed email, onboarding
and the tour completed, and space for one upload. For protected Vercel staging,
use an owner-approved short-lived link scoped to the exact deployment and
revoke it after the run, even if the test fails. For repeatability, set
`CLAUSLY_AI_PROVIDER=mock` and `CLAUSLY_EMBEDDING_PROVIDER=mock` in staging and
disable outbound mail and notification schedules there.

Set the following in your shell or a private secret manager:

| Variable | Value |
| --- | --- |
| `CLAUSLY_SMOKE_CONFIRM` | `staging-only` |
| `CLAUSLY_SMOKE_APP_ORIGIN` | Exact HTTPS staging app origin |
| `CLAUSLY_SMOKE_SUPABASE_ORIGIN` | Exact HTTPS staging Supabase origin |
| `CLAUSLY_SMOKE_EMAIL` | Disposable account email |
| `CLAUSLY_SMOKE_PASSWORD` | Disposable account password |
| `CLAUSLY_SMOKE_VERCEL_SHARE_URL` | Optional temporary Vercel link for the exact staging app origin; treat it as a secret |

```sh
npm ci
npx playwright install chromium
npx playwright test --config playwright.staging.config.mjs
```

The flow signs in, uploads a generated text-layer PDF, waits for analysis and
clauses, approves the generated reminder, checks persistence after reload,
deletes the exact document created in that run, and signs out. The test checks
that the deleted document is no longer readable. It does not verify removal of
the backing storage object or send any email. If upload is interrupted before
the ID is received, inspect the disposable account before retrying.

Keep credentials out of git and disable tracing and verbose Playwright logging when using
them. The suite is separate from the standard unit tests and CI.
