---
name: Finance Owl (iOS)
description: The owner's field notebook kept at the bank; the lscaturchio.xyz system translated to React Native.
colors:
  forest-ink: '#184e35'
  forest-ink-dark: '#42a979'
  forest-ink-soft: '#e3efe8'
  forest-ink-soft-dark: '#16291f'
  moss: '#397f5e'
  moss-dark: '#337154'
  paper: '#f9f8f5'
  paper-card: '#fbfaf9'
  paper-tinted: '#eeece7'
  paper-warm: '#f5ebe0'
  ink: '#1a1f23'
  ink-soft: '#363f48'
  ink-muted: '#606976'
  ink-subtle: '#6b7380'
  hairline: '#e2dbd5'
  hairline-strong: '#cfc5bb'
  night: '#111317'
  night-card: '#16181d'
  night-tinted: '#25272d'
  night-warm: '#22292f'
  night-ink: '#fafafa'
  night-ink-soft: '#d8dade'
  night-ink-muted: '#abb0ba'
  night-ink-subtle: '#868c98'
  night-hairline: '#292c32'
  night-hairline-strong: '#3a3e46'
  signal-error: '#a71b1b'
  signal-error-dark: '#e87d7d'
  signal-success: '#107535'
  signal-success-dark: '#21c45d'
  signal-warning: '#935f06'
  signal-warning-dark: '#f59f0a'
  scrim: 'rgba(10, 10, 10, 0.25)'
  scrim-dark: 'rgba(10, 10, 10, 0.55)'
  data-1: '#2f7d57'
  data-2: '#2a7f8f'
  data-3: '#b7791f'
  data-4: '#b5543c'
  data-5: '#7a4f8f'
  data-6: '#4a6fa5'
  data-7: '#6f7d2f'
  data-8: '#a8506b'
typography:
  display:
    fontFamily: 'Fraunces_600SemiBold'
    fontSize: '36px'
    fontWeight: 600
    letterSpacing: '-0.3px'
    fontFeature: 'tnum'
  headline:
    fontFamily: 'Fraunces_600SemiBold'
    fontSize: '24px'
    fontWeight: 600
    letterSpacing: '-0.3px'
  title:
    fontFamily: 'Fraunces_600SemiBold'
    fontSize: '20px'
    fontWeight: 600
    letterSpacing: '-0.3px'
  nav-title:
    fontFamily: 'Fraunces_600SemiBold'
    fontSize: '17px'
    fontWeight: 600
    letterSpacing: '-0.3px'
  body:
    fontFamily: 'InstrumentSans_400Regular'
    fontSize: '15px'
    fontWeight: 400
  control:
    fontFamily: 'InstrumentSans_600SemiBold'
    fontSize: '13px'
    fontWeight: 600
  label:
    fontFamily: 'IBMPlexMono_500Medium'
    fontSize: '11px'
    fontWeight: 500
    letterSpacing: '0.8px'
  figure-mono:
    fontFamily: 'IBMPlexMono_500Medium'
    fontSize: '11px'
    fontWeight: 500
    fontFeature: 'tnum'
rounded:
  sm: '6px'
  md: '8px'
  lg: '10px'
  xl: '14px'
  2xl: '18px'
  full: '9999px'
spacing:
  xs: '4px'
  sm: '8px'
  md: '12px'
  lg: '16px'
  xl: '20px'
  2xl: '24px'
  3xl: '32px'
  4xl: '40px'
  5xl: '48px'
components:
  button-primary:
    backgroundColor: '{colors.forest-ink}'
    textColor: '#ffffff'
    typography: '{typography.control}'
    rounded: '{rounded.xl}'
    padding: '12px 20px'
    height: '44px'
  button-secondary:
    backgroundColor: '{colors.paper-card}'
    textColor: '{colors.ink}'
    typography: '{typography.control}'
    rounded: '{rounded.xl}'
    padding: '12px 20px'
    height: '44px'
  button-secondary-pressed:
    backgroundColor: '{colors.paper-tinted}'
    textColor: '{colors.ink}'
    rounded: '{rounded.xl}'
    height: '44px'
  button-add:
    backgroundColor: '{colors.forest-ink}'
    textColor: '#ffffff'
    rounded: '{rounded.full}'
    size: '56px'
  card:
    backgroundColor: '{colors.paper-card}'
    textColor: '{colors.ink}'
    rounded: '{rounded.2xl}'
    padding: '24px'
  card-compact:
    backgroundColor: '{colors.paper-card}'
    textColor: '{colors.ink}'
    rounded: '{rounded.xl}'
    padding: '16px'
  list-group:
    backgroundColor: '{colors.paper-card}'
    textColor: '{colors.ink}'
    rounded: '{rounded.2xl}'
    padding: '0 16px'
  input-field:
    backgroundColor: '{colors.paper-card}'
    textColor: '{colors.ink}'
    typography: '{typography.control}'
    rounded: '{rounded.md}'
    padding: '12px 16px'
    height: '44px'
  chip-option:
    backgroundColor: '{colors.paper-card}'
    textColor: '{colors.ink}'
    rounded: '{rounded.lg}'
    padding: '12px'
  chip-option-selected:
    backgroundColor: '#184e3514'
    textColor: '{colors.ink}'
    rounded: '{rounded.lg}'
    padding: '12px'
  badge:
    backgroundColor: '{colors.hairline}'
    textColor: '{colors.ink-muted}'
    typography: '{typography.label}'
    rounded: '{rounded.sm}'
    padding: '2px 8px'
  wall-label:
    backgroundColor: 'transparent'
    textColor: '{colors.ink-muted}'
    typography: '{typography.label}'
    padding: '0'
  tab-bar:
    backgroundColor: '{colors.paper}'
    textColor: '{colors.ink-muted}'
---

# Design System: Finance Owl (iOS)

## Overview

**Creative North Star: "The Field Notebook, Kept at the Bank"**

This app does not have its own visual identity. It uses the owner's site system, defined in `lscaturchio.xyz/DESIGN.md` and its `.impeccable/design.json`, which all five of the owner's apps share. This file records how that system was translated to React Native in this package. Where the two files disagree on something web-specific (hover, `clamp()`, breakpoints, the noise grain), the site file covers the web and this file covers the app. On anything shared (palette, the three type voices, hairlines, the one pen), the site file wins. A change to the shared world is made there first.

Finance Owl reads like a notebook of money. A balance appears as a record: a wall label in mono caps naming it ("NET WORTH"), the figure set in Fraunces, and the metadata ("4 ACCOUNTS · $48,498.95 ASSETS") in the same mono beneath it. The screen is warm paper (or night paper in dark mode). Surfaces are the same paper one shade lighter, edged with a sand hairline. Forest Ink is the only chromatic accent outside status and charts. Nothing floats and nothing glows. It is not a fintech dashboard of tinted tiles on slate.

Native affordances are kept and dressed in the world rather than replaced: the stack header and tab bar, page-sheet modals, the system switch, `Alert`, and pull-to-refresh. The app adds three things the site doesn't have, all because it runs on a phone: every target is at least 44pt, lists are inset grouped, and there's a categorical `data` palette for chart and category marks.

**Key Characteristics:**

- Paper ground (#f9f8f5) with a cool night variant (#111317), chosen by `useColorScheme()` through `useColors()` and `makeStyles()`.
- One pen: Forest Ink fills the single primary action on a view and marks selection, the active tab, links and positive pace.
- Flat hairline surfaces: 1px sand borders, no shadow anywhere, headers and tab bar with shadows explicitly zeroed.
- Three voices in separate font families: Fraunces speaks, Instrument Sans reads and operates, IBM Plex Mono catalogues.
- Inset grouped lists: rows inside one bordered paper-card group, divided by 1px hairlines.
- 44pt minimum height on every button, input and tappable row.

## Colors

The site's palette carried over hex for hex. The app adds a few in-between steps the site leaves to opacity, and a separate categorical set for charts.

### Primary

- **Forest Ink** (#184e35 light / #42a979 dark; `primary`): the one pen. Fills the primary button and the floating add button, tints the active tab icon and label, colours "See All" links, the refresh spinner, selected options and a switch's on-track, and marks a positive figure such as Budget Remaining. On the dark value the text on a fill is night (#111317), not white (`onPrimary`).
- **Forest Ink Soft** (#e3efe8 / #16291f; `primarySoft`): a solid pale green for when an alpha tint would sit badly on a card.
- **Moss** (#397f5e / #337154; `secondary`): the site's secondary green. Defined and kept for parity, rarely seen.

### Neutral

- **Paper** (#f9f8f5; `background`): every screen, the header and the tab bar.
- **Paper Card** (#fbfaf9; `card`): cards, list groups, inputs, secondary buttons, sheets.
- **Paper Tinted** (#eeece7; `muted`): the pressed state of a row or secondary button, and the icon tile in the More list.
- **Paper Warm** (#f5ebe0; `accent`): carried for parity with the site.
- **Ink** (#1a1f23; `foreground`), **Ink Soft** (#363f48; `foregroundSoft`), **Ink Muted** (#606976; `mutedForeground`), **Ink Subtle** (#6b7380; `subtleForeground`): text from primary down to placeholder and footnote. Wall labels are Ink Muted.
- **Hairline** (#e2dbd5; `border`) and **Hairline Strong** (#cfc5bb; `borderStrong`): the rule, and a heavier rule for separators and progress tracks.
- **Night** (#111317), **Night Card** (#16181d), **Night Tinted** (#25272d), **Night Warm** (#22292f), **Night Ink** (#fafafa) through **Night Ink Subtle** (#868c98), **Night Hairline** (#292c32) and **Night Hairline Strong** (#3a3e46): the dark palette, a cool hue-220 page.

### Signal

- **Error** (#a71b1b / #e87d7d), **Success** (#107535 / #21c45d), **Warning** (#935f06 / #f59f0a): used only for status (over-budget fills, a negative net worth, validation, a pending badge, Sign Out). On light paper, Success and Warning are deeper than the site's values, so they still read as text on Paper Card. Warning has its own `onWarning` (white / black).
- **Scrim** (ink at 25% / 55%): the backdrop behind a bottom sheet. It is ink in both themes, following the site's Scrim Rule.

### Data

- **Data 1–8** (#2f7d57, #2a7f8f, #b7791f, #b5543c, #7a4f8f, #4a6fa5, #6f7d2f, #a8506b; `data`): eight muted categorical hues, the same in both themes. They colour chart bars and legend dots in `SpendingChart` (when a category has no colour of its own). Account and merchant avatars are neutral (Paper Tinted fill, Ink Soft initials); the category dot beside a transaction carries its category.

### Named Rules

**The One Pen Rule.** Forest Ink is the only chromatic accent outside status and data marks. It marks action, selection and positive pace, never area: a card is never filled with it.

**The Data Is Not an Accent Rule.** The `data` palette colours category marks only: chart bars, legend dots, budget category initials and category dots. It never colours a button, a heading, a border or a background.

**The Token-Only Rule.** No raw colour literal and no `StyleSheet.create` exists in `packages/mobile` outside `src/utils/theme.ts`. The root `eslint.config.mjs` enforces this with `no-restricted-syntax` errors that point to `useColors()` and `makeStyles()`. Transparency is a two-digit alpha suffix on a palette hex (`colors.primary + '30'`), which is why every palette value is six-digit hex.

## Typography

**Display Font:** Fraunces (`Fraunces_600SemiBold`)
**Body Font:** Instrument Sans (`InstrumentSans_400Regular`, `_500Medium`, `_600SemiBold`, `_700Bold`)
**Label/Mono Font:** IBM Plex Mono (`IBMPlexMono_500Medium`)

**Character:** These are the site's three voices. Fraunces carries the headings and the hero figures, Instrument Sans carries reading text and controls, and Plex Mono is the wall label beside every figure.

On native, every weight is its own font family. Styles spread a role from `font` in `theme.ts` (`...font.display`, `...font.semibold`, `...font.label`) and never set `fontWeight`. The families load with `useFonts` from `expo-font` in `app/_layout.tsx`. That file holds the splash screen until the fonts are ready, or until loading fails, so a font error doesn't hang the app. Only one Fraunces weight ships (600), so the hierarchy steps by size, not by weight.

### Hierarchy

- **Display** (Fraunces 600, 36pt, −0.3 tracking, tabular figures): the net-worth balance in the Dashboard hero, and nothing else.
- **Headline** (Fraunces 600, 24pt): the title on the auth and lock screens. The 30pt step (`3xl`) is used only for the health-score number and the error fallback's title.
- **Title** (Fraunces 600, 20pt): section headings ("Spending by Category"), summary figures, empty-state titles.
- **Nav Title** (Fraunces 600, 17pt): stack header titles, sheet headers, the user's name on More.
- **Body** (Instrument Sans 400/500, 15pt): transaction names and reading text.
- **Control** (Instrument Sans 500/600, 13pt): button labels, row titles, links, input text. Row subtitles and footnotes use Instrument Sans 400 at 11pt in Ink Muted or Ink Subtle.
- **Label** (Plex Mono 500, 11pt, uppercase, 0.8 tracking, Ink Muted): wall labels, section labels, date group headers, the result count, transaction meta, badge text.
- **Figure Mono** (Plex Mono 500, 11–13pt, normal case, tabular figures): secondary amounts such as "$412 / $500" and "74% of $1,230".

### Named Rules

**The Wall Label Rule.** Every date, count, category and metadata line is set in `font.label`: mono, uppercase, tracked, muted. Metadata never uses the body or heading voice.

**The Serif Speaks Rule.** Fraunces appears only in headings, header titles and hero figures. Never on a button, an input, a tab label or a row title.

**The Family-Not-Weight Rule.** Pick the weight by spreading the `font` role. Setting `fontWeight` on a custom family falls back to the system face on iOS.

## Layout

Every screen is a single column on paper with 16pt side padding (`spacing.lg`). Vertical rhythm comes from `gap` on the scroll content: 32pt between Dashboard sections (`3xl`), 16pt between the stacked groups on More, and 12pt from a section heading to its content. Cards pad at 24pt (hero), 20pt (chart, settings cards) or 16pt (summary cards, list-group sides). The bottom of each scroll view gets 40–48pt of clearance, plus room for the floating add button on Transactions.

Two-up layouts are equal halves only where the content is a pair: the Dashboard summary row (Monthly Spending and Budget Remaining) and the two-column period options in the budget sheet. Long lists don't tile: Transactions is a flat list grouped by date under mono date headers, each followed by a hairline that runs to the edge.

The stack header and the tab bar stay native. Both sit on Paper with a 1px hairline (bottom of the header, top of the tab bar). The active tab is Forest Ink, inactive tabs are Ink Muted, and tab labels are Instrument Sans 500 at 11pt. Sheets are `presentationStyle="pageSheet"` modals, or a bottom sheet over the scrim with 18pt top corners.

## Elevation & Depth

Flat paper. No surface casts a shadow. The header sets `shadowOpacity: 0` and `elevation: 0`, the tab bar sets `elevation: 0`, and no component sets `shadow*` or `elevation` anywhere. Depth comes from three tints of the same paper (Card lighter, Tinted for pressed, Paper behind), from the 1px hairline around every container, and from the scrim behind a bottom sheet. The site's two sanctioned shadows (the nav sheet and the CTA ledge) don't carry over: the native header is opaque paper, and the primary button has no ledge.

### Named Rules

**The Flat Paper Rule.** No shadow or elevation on any surface. A pressed control changes tint (to Paper Tinted, or to 85% opacity on a filled button). It doesn't lift or scale.

**The Sand Hairline Rule.** Containers and dividers are 1px of Hairline. Dividers inside a group may drop to 25% (`border + '40'`). A rule is never grey and never thicker than 1px. Progress tracks are the only filled use of the hairline colour.

## Shapes

Soft-cornered paper, using the site's radius steps. Hero cards and list groups use 18pt (`2xl`). Summary cards, chart and settings cards, the More list and buttons use 14pt (`xl`). Option chips and icon tiles use 10pt (`lg`). Inputs use 8pt (`md`). Badges use 6pt (`sm`). Avatars, progress bars and the add button are fully round. Every container border is 1px Hairline. Status dots (10pt) and category dots (6pt) are the only purely circular marks smaller than an avatar.

## Components

The controls are refined and restrained: hairline-edged paper, one filled green action per view, and native widgets coloured from the palette.

### Buttons

- **Shape:** 14pt corners (`xl`), at least 44pt tall, 12pt vertical padding, label in Instrument Sans 600 at 13pt.
- **Primary:** Forest Ink fill, `onPrimary` label. Pressed drops to 85% opacity. A loading state replaces the label with a small `ActivityIndicator` in `onPrimary`. One per view: "Sign In", "Update Password", "Link Accounts on Web", "Create Budget".
- **Secondary:** Paper Card fill, 1px Hairline, Ink label. Pressed fills Paper Tinted.
- **Destructive (Sign Out):** Error text and icon, with a 1px border of Error at 19% and a 3% fill of Error. Pressed fill rises to 9%. The fill stays a tint, never solid red.
- **Add (floating):** a 56pt fully round Forest Ink button with a plus, fixed 20pt from the bottom-right on Transactions. It is that screen's one primary action.

### Chips

- **Option chip** (budget period): Paper Card, 1px Hairline, 10pt corners, 12pt padding, a 13pt semibold label over an 11pt caption. When selected, the border goes to Forest Ink at 60% and the fill to Forest Ink at 8%, and the label and caption turn Forest Ink. Pressed fills Hairline.
- **Badge** (2FA status, Pending): 6pt corners, `font.label` text. Positive is Forest Ink text on a Forest Ink tint, off is Ink Muted on Hairline, and pending is Warning on a Warning tint with a Warning border.

### Cards / Containers

- **Corner Style:** 18pt for the net-worth hero and list groups, 14pt for everything else.
- **Background:** Paper Card on Paper.
- **Shadow Strategy:** none (see Elevation & Depth).
- **Border:** 1px Hairline.
- **Internal Padding:** 24pt hero, 20pt chart, health and settings cards, 16pt summary cards.

### Inset Grouped List (signature)

Rows sit inside one Paper Card group with 1px Hairline edges, and 1px Hairline rules between rows. Accounts and Recent Transactions on the Dashboard pad 16pt at the sides and put the rule on each row after the first. On More, the settings list clips its rows to the group and draws each rule at 25%. Each settings row is 40pt Paper Tinted icon tile, a 13pt semibold title, an 11pt muted subtitle and a chevron in Ink Subtle. Every row fills Paper Tinted while pressed. Transaction rows lead with a 40pt round neutral avatar (Paper Tinted, Ink Soft initials).

### Inputs / Fields

- **Style:** Paper Card, 1px Hairline, 8pt corners, 16pt horizontal padding, at least 44pt tall, Instrument Sans 400 at 13pt in Ink, placeholder in Ink Subtle.
- **Pickers:** a trigger row in the same field style that opens a list. Selection shows the chosen name with its category dot.
- **Switches:** the native `Switch`. The on-track and on-thumb are Forest Ink, and the off-track is Hairline.

### Navigation

- **Header:** the native stack header on Paper with a bottom hairline, title in Fraunces at 17pt, tint Ink.
- **Tab bar:** four tabs (Dashboard, Transactions, Budgets, More) with stroked SVG icons. Paper ground and top hairline, Forest Ink when active, Ink Muted otherwise, labels in Instrument Sans 500 at 11pt.
- **Section link:** "See All" in Instrument Sans 500 at 13pt, Forest Ink, at the right of a Fraunces section heading.

### Wall Label (signature)

`font.label` at 11pt in Ink Muted: "NET WORTH", "MONTHLY SPENDING", "PUSH NOTIFICATIONS", date group headers, "4 ACCOUNTS", transaction meta joined by a `·` in Hairline Strong. A figure on this app gets one directly above it, the way the site puts a placard beside each piece of work.

### Progress

Fully round bars: 8pt on budget rows, 5pt in the summary card. The track is Hairline (60% on rows). The fill is Forest Ink below 80%, Warning from 80% and Error at 100% or more, and the fill width stops at 100%.

## Do's and Don'ts

### Do:

- **Do** take every colour from `useColors()` or the `makeStyles((colors) => …)` callback, and build styles with `makeStyles` so light and dark compile once each.
- **Do** spread a `font` role (`display`, `regular`, `medium`, `semibold`, `bold`, `mono`, `label`) instead of setting `fontWeight`.
- **Do** put a mono wall label above every figure, and set dates, counts and metadata in `font.label`.
- **Do** give each view at most one filled Forest Ink button. Everything else is a Paper Card secondary, a Forest Ink text link or a native control.
- **Do** build lists as inset grouped Paper Card groups with 1px Hairline rules, and fill Paper Tinted on press.
- **Do** give every button, input and tappable row a `minHeight` of 44.
- **Do** keep the native header, tab bar, page sheets, switches and alerts, coloured from the palette.
- **Do** use Fraunces with tabular figures for hero and summary money, and Plex Mono for secondary amounts.

### Don't:

- **Don't** add `shadow*` or `elevation` to any surface. Separation is a hairline, a paper tint or the scrim.
- **Don't** write a hex or `rgba()` literal, or call `StyleSheet.create`, outside `src/utils/theme.ts`. The lint guard rejects both.
- **Don't** use a `data` colour for anything but chart and category marks.
- **Don't** set Fraunces on controls, tab labels or row titles, or Plex Mono on headings or body text.
- **Don't** introduce a second accent, or use the signal colours as decoration. They report status.
- **Don't** use neutral grey for rules or surfaces. Light neutrals are warm paper and dark neutrals are cool night.
