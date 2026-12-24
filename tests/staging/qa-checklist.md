# Clausly staging QA checklist

Use synthetic data and a disposable account. Do not reuse a production account or a credential previously shared in chat. Keep GitHub PR #117 draft until the automated web journey passes on the exact candidate deployment.

## Before running

1. Record the PR head SHA. In Vercel, verify the deployment is Ready, its Git SHA matches the candidate, and its target is `staging` (not a Preview for the same commit). Verify both public and server database configuration target the isolated Supabase project.
2. Confirm the disposable account is email-confirmed, has completed onboarding and the tour, and has space for one document. Put credentials in the runner's private secret storage; don't put them in the command, screenshots, or reports.
3. Confirm outbound email and scheduled dispatch are disabled for staging. If protected deployment access is needed, use a temporary link scoped to that exact deployment. Check that you can revoke it before creating it.
4. Follow the environment and runner instructions in [README.md](README.md). Keep Playwright tracing off and don't paste raw failure artifacts into a ticket without checking their contents.

## Pass criteria

| Check | Required result |
| --- | --- |
| Web identity | The authenticated profile matches the disposable staging account. |
| Web upload and analysis | A synthetic PDF reaches Ready and has clauses. |
| Web reminder | The generated suggestion can be approved and still shows as approved after reload. |
| Web cleanup | The document created by this run is deleted and its detail endpoint returns 404. Blob cleanup is not covered by this check. |
| Web sign-out | The protected dashboard redirects to login after sign-out. |
| iOS auth | Email/password reaches Documents; quitting and reopening restores the session; after Settings > Sign out, a second relaunch stays signed out. Record whether tested in Expo Go or the native build. |

## After running

Revoke temporary Vercel access even if a check fails. Inspect the disposable account for orphaned test data if the upload was interrupted before a document ID was captured, then remove that account when no longer needed. Record the SHA, staging target, device or browser, and each result in Linear without credentials, document contents, or share URLs. A manual web walkthrough does not satisfy the #117 merge gate.
