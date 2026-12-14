import { StyleSheet, useColorScheme } from 'react-native';
import type { TextStyle } from 'react-native';

/**
 * Design tokens from lscaturchio.xyz (src/app/globals.css `:root` / `.dark`).
 * Hex values are the site's HSL tokens converted, so `+ '80'`-style alpha suffixes work.
 */
export interface Palette {
  background: string;
  card: string;
  muted: string;
  accent: string;
  border: string;
  borderStrong: string;
  foreground: string;
  foregroundSoft: string;
  mutedForeground: string;
  subtleForeground: string;
  primary: string;
  onPrimary: string;
  primarySoft: string;
  secondary: string;
  success: string;
  warning: string;
  onWarning: string;
  destructive: string;
  scrim: string;
  shadow: string;
  /** Categorical colors for charts, account types and category avatars. */
  data: readonly string[];
}

const data = [
  '#2f7d57',
  '#2a7f8f',
  '#b7791f',
  '#b5543c',
  '#7a4f8f',
  '#4a6fa5',
  '#6f7d2f',
  '#a8506b',
] as const;

export const palettes: Record<'light' | 'dark', Palette> = {
  light: {
    background: '#f9f8f5',
    card: '#fbfaf9',
    muted: '#eeece7',
    accent: '#f5ebe0',
    border: '#e2dbd5',
    borderStrong: '#cfc5bb',
    foreground: '#1a1f23',
    foregroundSoft: '#363f48',
    mutedForeground: '#606976',
    subtleForeground: '#6b7380',
    primary: '#184e35',
    onPrimary: '#ffffff',
    primarySoft: '#e3efe8',
    secondary: '#397f5e',
    success: '#107535',
    warning: '#935f06',
    onWarning: '#ffffff',
    destructive: '#a71b1b',
    scrim: 'rgba(10, 10, 10, 0.25)',
    shadow: '#000000',
    data,
  },
  dark: {
    background: '#111317',
    card: '#16181d',
    muted: '#25272d',
    accent: '#22292f',
    border: '#292c32',
    borderStrong: '#3a3e46',
    foreground: '#fafafa',
    foregroundSoft: '#d8dade',
    mutedForeground: '#abb0ba',
    subtleForeground: '#868c98',
    primary: '#42a979',
    onPrimary: '#111317',
    primarySoft: '#16291f',
    secondary: '#337154',
    success: '#21c45d',
    warning: '#f59f0a',
    onWarning: '#000000',
    destructive: '#e87d7d',
    scrim: 'rgba(10, 10, 10, 0.55)',
    shadow: '#000000',
    data,
  },
};

export function useColors(): Palette {
  return useColorScheme() === 'dark' ? palettes.dark : palettes.light;
}

/** Builds both themes' StyleSheets once; the returned hook picks the active one. */
export function makeStyles<T extends StyleSheet.NamedStyles<T>>(factory: (colors: Palette) => T) {
  const light = StyleSheet.create(factory(palettes.light));
  const dark = StyleSheet.create(factory(palettes.dark));
  return function useStyles(): T {
    return useColorScheme() === 'dark' ? dark : light;
  };
}

/** Loaded in app/_layout.tsx; keys are the family names below. */
export const fontFamily = {
  display: 'Fraunces_600SemiBold',
  regular: 'InstrumentSans_400Regular',
  medium: 'InstrumentSans_500Medium',
  semibold: 'InstrumentSans_600SemiBold',
  bold: 'InstrumentSans_700Bold',
  mono: 'IBMPlexMono_500Medium',
} as const;

/**
 * Each custom font weight is its own family, so set the family rather than `fontWeight`.
 * Headings use `display`; small uppercase labels and metadata use `label`.
 */
export const font = {
  regular: { fontFamily: fontFamily.regular },
  medium: { fontFamily: fontFamily.medium },
  semibold: { fontFamily: fontFamily.semibold },
  bold: { fontFamily: fontFamily.bold },
  display: { fontFamily: fontFamily.display, letterSpacing: -0.3 },
  mono: { fontFamily: fontFamily.mono },
  label: { fontFamily: fontFamily.mono, textTransform: 'uppercase', letterSpacing: 0.8 },
} satisfies Record<string, TextStyle>;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  '2xl': 24,
  '3xl': 32,
  '4xl': 40,
  '5xl': 48,
} as const;

export const fontSize = {
  xs: 11,
  sm: 13,
  base: 15,
  lg: 17,
  xl: 20,
  '2xl': 24,
  '3xl': 30,
  '4xl': 36,
} as const;

export const borderRadius = {
  sm: 6,
  md: 8,
  lg: 10,
  xl: 14,
  '2xl': 18,
  full: 9999,
} as const;
