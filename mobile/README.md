# Clausly mobile (Expo)

iOS-first Expo / React Native app. Plan and step tracker: [`docs/mobile/`](../docs/mobile/).

This folder has its own `package.json` and lockfile. It is not part of the root npm
workspaces, and the web's lint, `tsc` and vitest ignore it.

```
cd mobile
npm ci
npm run lint
npm run typecheck
npm test          # jest-expo
npm start         # Expo dev server (needs a Mac + Simulator or Expo Go for iOS)
```

Use `npx expo install <pkg>` to add dependencies so versions match the Expo SDK.
No secrets belong in this folder: the app will use the Supabase anon key and the
user's own session only.

## Layout

- `src/theme/tokens.ts` — native design tokens mapped from the web's `src/app/globals.css`
  (colors as sRGB hex, radii, spacing, type). `__tests__/tokens.test.ts` re-derives every
  color from the CSS and fails if the web palette changes without this file following.
- `src/theme/ThemeProvider.tsx` — light/dark follows the device appearance; use `useTheme()`.
- `src/navigation/RootTabs.tsx` — Documents / Reminders / Settings tab shell (Reminders and Settings are placeholders until S15/S16). `DocumentsStack.tsx` holds the list and detail screens inside the Documents tab.
- `src/auth/` — `AuthProvider` (restore, sign-in, sign-out, foreground-only refresh, `getAccessToken` for the shared API client's bearer auth), `secureStorage` (Keychain, chunked), `supabase` (anon key + user session only).
- `src/config.ts` — reads `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY`; copy `.env.example` to `.env.local` and point it at a **staging** project. Without them the app shows a "not configured" sign-in screen.
- `src/documents/` — read-only documents list: `source` (supabase-js under RLS, list columns only), `cache` (per-user AsyncStorage copy, cleared on sign-out), `useDocuments` (react-query, stale-while-revalidate), `DocumentRow`. Document detail: `detail` (columns and mapping), `useDocument` (memory only: contract text is never cached on disk), `ClauseCard`, `failure` (titles match the web, enforced by a test).
