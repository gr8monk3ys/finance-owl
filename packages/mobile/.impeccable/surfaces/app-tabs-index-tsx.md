---
version: 1
slug: 'app-tabs-index-tsx'
primary_target: 'app/(tabs)/index.tsx'
related_targets:
  [
    'app/(tabs)/transactions.tsx',
    'app/(tabs)/budgets.tsx',
    'app/(tabs)/more.tsx',
    'app/(auth)/login.tsx',
  ]
---

## Scope

All app screens (auth, Dashboard, Transactions, Budgets, More, lock screen, error fallback). Mode: Operate. Redesign into a pinned world; product content and function unchanged; native affordances kept (tab bar, stack navigation, sheets, switches, alerts).

## Direction contract

THESIS: A finance companion that reads like the owner's field notebook kept at the bank: numbers set as records, not as a fintech dashboard of glowing tiles. Refuses the dark slate/emerald neon-dashboard default.

OWN-WORLD: Paper ground (#f9f8f5) and night variant (#111317); Forest Ink (#184e35 / #42a979) as the one pen for primary action, selection, and positive pace; sand hairlines (#e2dbd5 / #292c32) instead of shadows; paper-card surfaces at 14–18px radius; Fraunces for screen and section headings and the hero balance, Instrument Sans for reading and controls, IBM Plex Mono uppercase wall labels for every date, count and metadata line. Signal colours only for status.

STORY: The visitor opens the app, reads net worth and budget pace at a glance, scans recent records, adds or adjusts something, and leaves.

FIRST VIEWPORT: Dashboard: standard header and tab bar on paper; a flat paper-card hero with a mono "NET WORTH" wall label, the balance in Fraunces at 36pt, and mono meta beneath; two equal summary cards below; section headings in Fraunces with a Forest Ink "See all" link. Primary action is the one filled Forest Ink button where a screen has one.

FORM: seed: none (pinned) — "the visual world is the owner's site, defined in lscaturchio.xyz/DESIGN.md and .impeccable/design.json … Treat this as a redesign into that world, mode = Operate (app UI)". Signature move: the wall label, mono uppercase metadata beside every figure.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
