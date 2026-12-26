# Finance Owl Mobile

Native iOS and Android app built with Expo and `expo-router`.

## Setup

1. Install dependencies from the monorepo root: `bun install`
2. Copy `packages/mobile/.env.example` to `.env` and set `EXPO_PUBLIC_API_URL`
3. Start the app: `bun run --filter @finance-owl/mobile start`
4. Run on a simulator or emulator with `bun run --filter @finance-owl/mobile ios` or `bun run --filter @finance-owl/mobile android`

## Release Checks

- Run the repo-wide launch audit: `bun run launch:check`
- Validate the project config: `bun run --filter @finance-owl/mobile check:expo`
- Create native projects when needed: `bun run --filter @finance-owl/mobile prebuild`
- Export a production bundle for iOS: `bun run --filter @finance-owl/mobile export:ios`
- Export a production bundle for Android: `bun run --filter @finance-owl/mobile export:android`

## Notes

- The mobile app talks directly to the backend API; it does not wrap the web app.
- Use an HTTPS API URL for physical devices and production builds.
- `expo.install.exclude` in `package.json` skips the SDK version check for `expo` and `expo-router` for now. Expo's check wants the newest SDK 58 patch (expo 58.1.1, expo-router 58.0.34, published 2026-12-02), but the 7-day `minimumReleaseAge` in `bunfig.toml` blocks installing those until 2026-12-09. After that date, bump both packages and remove them from the exclude list. `@sentry/react-native` stays excluded on purpose.
