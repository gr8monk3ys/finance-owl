# Product

<!-- impeccable:product-schema 1 -->

Facts marked _(inferred)_ come from the repository and the owner's restyle brief, not from an interview; confirm or correct them.

## Platform

ios

## Users

People who run Finance Owl on their own infrastructure and want a pocket view of their own money: balances, recent spending, and budget pace. _(inferred from the root README and the mobile screens)_

## Product Purpose

The iOS companion to the self-hosted Finance Owl web app. It reads from the owner's backend API (`EXPO_PUBLIC_API_URL`) and covers the glanceable jobs: net worth, monthly spending, budget progress, recent transactions, and quick transaction/budget entry. Account linking, billing, data export and other heavy settings stay in the web app and open from the More tab.

## Positioning

Privacy-first and self-hosted: financial data stays on the user's own servers. The app talks directly to that backend; it does not wrap the web app.

## Operating Context

Short sessions on a phone, often one-handed, checking a number or logging a purchase. A biometric lock covers the app after five minutes in the background.

## Capabilities and Constraints

- Expo SDK 52 / React Native 0.76 with expo-router; the live iOS build path is EAS (`app.config.js`, `eas.json`). `capacitor.config.ts` is an empty legacy stub.
- Tabs: Dashboard, Transactions, Budgets, More. Auth: login and register.
- Bundle identifier `com.financeowl.app`.

## Brand Commitments

- Name: Finance Owl. App icon is the "FO" monogram in the owner's personal-site icon pattern.
- Visual world is pinned by the owner to their personal site, lscaturchio.xyz (`DESIGN.md` and `.impeccable/design.json` in that repo), shared across the owner's apps so they read as one family.

## Evidence on Hand

No screenshots, testimonials, or user metrics exist in this repository. Do not fabricate them.

## Product Principles

- The number first: a balance or remaining budget is readable without interpretation.
- The web app does the heavy lifting; the phone stays fast and narrow.
- The user's data is theirs; nothing in the app implies a third-party service holds it.
