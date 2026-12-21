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
