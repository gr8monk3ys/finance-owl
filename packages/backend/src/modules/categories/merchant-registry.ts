/**
 * The merchant registry: one place that knows what a raw bank-feed merchant
 * string is. `lookupMerchant` answers every question the app asks about it --
 * canonical name, subscription category, the user's own category, and how to
 * cancel -- so adding a merchant no longer means editing several files.
 *
 * Pure on purpose: no DI, no database. The data tables it reads are
 * `MERCHANT_DATABASE` (spending category per merchant), the alias and keyword
 * tables below (subscription detection), and the cancellation catalog.
 */
import {
  findCancellationEntry,
  type CancellationCatalogEntry,
} from '../subscriptions/cancellation-catalog';
import type { CategoryPath } from './default-categories';
import { MERCHANT_DATABASE } from './merchant-database';

export type SubscriptionCategory =
  | 'streaming'
  | 'music'
  | 'fitness'
  | 'software'
  | 'food_delivery'
  | 'news'
  | 'gaming'
  | 'productivity'
  | 'cloud_storage'
  | 'insurance'
  | 'utilities'
  | 'telecom'
  | 'education'
  | 'health'
  | 'finance'
  | 'other';

/**
 * The explicit translation between the two category vocabularies: the
 * snake_case buckets subscription detection speaks, and the user-facing
 * two-level tree in `default-categories.ts`. Each target is type-checked
 * against that tree. Where `MERCHANT_DATABASE` already files a kind of
 * merchant under a category (adobe, notion, dropbox all sit under
 * Shopping > Online Shopping) this table agrees with it.
 */
export const SUBSCRIPTION_CATEGORY_TO_USER_CATEGORY: Record<
  SubscriptionCategory,
  CategoryPath | null
> = {
  streaming: { category: 'Entertainment', subcategory: 'Streaming Services' },
  music: { category: 'Entertainment', subcategory: 'Music' },
  fitness: { category: 'Health & Medical', subcategory: 'Gym & Fitness' },
  software: { category: 'Shopping', subcategory: 'Online Shopping' },
  food_delivery: { category: 'Food & Drink', subcategory: 'Restaurants' },
  news: { category: 'Entertainment', subcategory: 'Books' },
  gaming: { category: 'Entertainment', subcategory: 'Games' },
  productivity: { category: 'Shopping', subcategory: 'Online Shopping' },
  cloud_storage: { category: 'Shopping', subcategory: 'Online Shopping' },
  insurance: { category: 'Financial', subcategory: 'Insurance' },
  utilities: { category: 'Utilities', subcategory: null },
  telecom: { category: 'Utilities', subcategory: 'Phone' },
  education: { category: 'Education', subcategory: 'Tuition' },
  health: { category: 'Health & Medical', subcategory: 'Doctor' },
  finance: { category: 'Financial', subcategory: null },
  other: null,
};

/**
 * Maps merchant name keywords to subscription categories.
 * Ordered from most-specific to least-specific within each category.
 */
const CATEGORY_KEYWORDS: [string, SubscriptionCategory][] = [
  // Streaming
  ['netflix', 'streaming'],
  ['hulu', 'streaming'],
  ['disney+', 'streaming'],
  ['disney plus', 'streaming'],
  ['hbo max', 'streaming'],
  ['hbo', 'streaming'],
  ['paramount+', 'streaming'],
  ['paramount plus', 'streaming'],
  ['peacock', 'streaming'],
  ['apple tv', 'streaming'],
  ['crunchyroll', 'streaming'],
  ['prime video', 'streaming'],
  ['funimation', 'streaming'],
  ['mubi', 'streaming'],
  ['criterion', 'streaming'],
  ['discovery+', 'streaming'],
  ['showtime', 'streaming'],
  ['starz', 'streaming'],
  ['britbox', 'streaming'],
  ['curiosity stream', 'streaming'],
  ['youtube premium', 'streaming'],
  ['apple one', 'streaming'],
  // Music
  ['spotify', 'music'],
  ['apple music', 'music'],
  ['youtube music', 'music'],
  ['tidal', 'music'],
  ['deezer', 'music'],
  ['pandora', 'music'],
  ['amazon music', 'music'],
  ['soundcloud', 'music'],
  ['audible', 'music'],
  ['sirius', 'music'],
  ['siriusxm', 'music'],
  // Fitness
  ['planet fitness', 'fitness'],
  ['orangetheory', 'fitness'],
  ['peloton', 'fitness'],
  ['la fitness', 'fitness'],
  ['24 hour fitness', 'fitness'],
  ['anytime fitness', 'fitness'],
  ['equinox', 'fitness'],
  ['gold gym', 'fitness'],
  ['golds gym', 'fitness'],
  ['crossfit', 'fitness'],
  ['classpass', 'fitness'],
  ['strava', 'fitness'],
  ['fitbit', 'fitness'],
  ['myfitnesspal', 'fitness'],
  ['noom', 'fitness'],
  ['whoop', 'fitness'],
  ['gym membership', 'fitness'],
  // Software / SaaS
  ['adobe', 'software'],
  ['creative cloud', 'software'],
  ['jetbrains', 'software'],
  ['figma', 'software'],
  ['sketch', 'software'],
  ['github', 'software'],
  ['gitlab', 'software'],
  ['bitbucket', 'software'],
  ['1password', 'software'],
  ['lastpass', 'software'],
  ['dashlane', 'software'],
  ['nordvpn', 'software'],
  ['expressvpn', 'software'],
  ['surfshark', 'software'],
  ['protonvpn', 'software'],
  ['bitwarden', 'software'],
  ['hover', 'software'],
  ['namecheap', 'software'],
  ['godaddy', 'software'],
  ['cloudflare', 'software'],
  ['vercel', 'software'],
  ['heroku', 'software'],
  ['digitalocean', 'software'],
  ['aws', 'software'],
  ['openai', 'software'],
  ['chatgpt', 'software'],
  ['anthropic', 'software'],
  ['claude', 'software'],
  // Food Delivery
  ['doordash', 'food_delivery'],
  ['uber eats', 'food_delivery'],
  ['grubhub', 'food_delivery'],
  ['postmates', 'food_delivery'],
  ['instacart', 'food_delivery'],
  ['hellofresh', 'food_delivery'],
  ['blue apron', 'food_delivery'],
  ['factor', 'food_delivery'],
  ['freshly', 'food_delivery'],
  ['daily harvest', 'food_delivery'],
  // News / Media
  ['new york times', 'news'],
  ['nytimes', 'news'],
  ['wall street journal', 'news'],
  ['wsj', 'news'],
  ['washington post', 'news'],
  ['bloomberg', 'news'],
  ['economist', 'news'],
  ['atlantic', 'news'],
  ['substack', 'news'],
  ['medium', 'news'],
  ['the information', 'news'],
  ['wired', 'news'],
  ['ars technica', 'news'],
  // Gaming
  ['xbox game pass', 'gaming'],
  ['playstation plus', 'gaming'],
  ['ps plus', 'gaming'],
  ['psn', 'gaming'],
  ['nintendo switch online', 'gaming'],
  ['ea play', 'gaming'],
  ['xbox live', 'gaming'],
  ['apple arcade', 'gaming'],
  ['steam', 'gaming'],
  ['twitch', 'gaming'],
  ['discord', 'gaming'],
  ['humble bundle', 'gaming'],
  // Productivity
  ['microsoft 365', 'productivity'],
  ['office 365', 'productivity'],
  ['office', 'productivity'],
  ['notion', 'productivity'],
  ['evernote', 'productivity'],
  ['todoist', 'productivity'],
  ['asana', 'productivity'],
  ['slack', 'productivity'],
  ['zoom', 'productivity'],
  ['grammarly', 'productivity'],
  ['canva', 'productivity'],
  ['linear', 'productivity'],
  ['monday.com', 'productivity'],
  ['clickup', 'productivity'],
  ['trello', 'productivity'],
  ['linkedin premium', 'productivity'],
  // Cloud Storage
  ['google one', 'cloud_storage'],
  ['icloud', 'cloud_storage'],
  ['dropbox', 'cloud_storage'],
  ['onedrive', 'cloud_storage'],
  ['one drive', 'cloud_storage'],
  ['box', 'cloud_storage'],
  ['backblaze', 'cloud_storage'],
  // Insurance
  ['state farm', 'insurance'],
  ['geico', 'insurance'],
  ['progressive', 'insurance'],
  ['allstate', 'insurance'],
  ['liberty mutual', 'insurance'],
  ['usaa', 'insurance'],
  ['farmers insurance', 'insurance'],
  ['nationwide', 'insurance'],
  ['metlife', 'insurance'],
  ['aetna', 'insurance'],
  ['cigna', 'insurance'],
  ['united health', 'insurance'],
  ['unitedhealth', 'insurance'],
  ['anthem', 'insurance'],
  ['blue cross', 'insurance'],
  ['blue shield', 'insurance'],
  ['kaiser', 'insurance'],
  ['lemonade', 'insurance'],
  // Utilities
  ['electric', 'utilities'],
  ['power', 'utilities'],
  ['energy', 'utilities'],
  ['water', 'utilities'],
  ['gas', 'utilities'],
  ['sewage', 'utilities'],
  ['waste', 'utilities'],
  ['utility', 'utilities'],
  ['utilities', 'utilities'],
  ['pgande', 'utilities'],
  ['pg&e', 'utilities'],
  ['conedison', 'utilities'],
  ['con edison', 'utilities'],
  ['duke energy', 'utilities'],
  ['dominion', 'utilities'],
  ['southern company', 'utilities'],
  // Telecom
  ['verizon', 'telecom'],
  ['t-mobile', 'telecom'],
  ['at&t', 'telecom'],
  ['att', 'telecom'],
  ['sprint', 'telecom'],
  ['comcast', 'telecom'],
  ['xfinity', 'telecom'],
  ['spectrum', 'telecom'],
  ['cox', 'telecom'],
  ['centurylink', 'telecom'],
  ['frontier', 'telecom'],
  ['google fi', 'telecom'],
  ['mint mobile', 'telecom'],
  ['visible', 'telecom'],
  // Education
  ['coursera', 'education'],
  ['udemy', 'education'],
  ['skillshare', 'education'],
  ['masterclass', 'education'],
  ['brilliant', 'education'],
  ['duolingo', 'education'],
  ['linkedin learning', 'education'],
  ['pluralsight', 'education'],
  ['codecademy', 'education'],
  ['udacity', 'education'],
  // Health
  ['headspace', 'health'],
  ['calm', 'health'],
  ['betterhelp', 'health'],
  ['talkspace', 'health'],
  ['nurx', 'health'],
  ['hims', 'health'],
  ['hers', 'health'],
  ['cerebral', 'health'],
  // Finance
  ['robinhood', 'finance'],
  ['acorns', 'finance'],
  ['betterment', 'finance'],
  ['wealthfront', 'finance'],
  ['ynab', 'finance'],
  ['mint', 'finance'],
  ['personal capital', 'finance'],
  ['quicken', 'finance'],
  ['quickbooks', 'finance'],
  ['turbotax', 'finance'],
  ['credit karma', 'finance'],
  ['experian', 'finance'],
];

/**
 * Known subscription service names for normalizing merchant name variants.
 * Key = lowercased variant, value = canonical name.
 */
const KNOWN_SERVICES: Record<string, string> = {
  // Netflix
  netflix: 'netflix',
  'netflix.com': 'netflix',
  'netflix inc': 'netflix',
  'netflix.com inc': 'netflix',
  'netflix digital': 'netflix',
  // Spotify
  spotify: 'spotify',
  'spotify usa': 'spotify',
  'spotify ab': 'spotify',
  'spotify premium': 'spotify',
  'spotify technology': 'spotify',
  // Hulu
  hulu: 'hulu',
  'hulu llc': 'hulu',
  'hulu.com': 'hulu',
  // Disney+
  'disney+': 'disney+',
  'disney plus': 'disney+',
  disneyplus: 'disney+',
  'walt disney': 'disney+',
  'disney streaming': 'disney+',
  // Amazon
  'amazon prime': 'amazon prime',
  'amzn prime': 'amazon prime',
  'prime membership': 'amazon prime',
  'amazon prime*': 'amazon prime',
  'amzn mktp': 'amazon',
  'amazon.com': 'amazon',
  'amazon digital': 'amazon',
  // Apple
  'apple music': 'apple music',
  'apple.com/bill': 'apple services',
  'apple.com': 'apple services',
  itunes: 'apple services',
  'apple tv+': 'apple tv+',
  'apple tv plus': 'apple tv+',
  'apple icloud': 'icloud',
  icloud: 'icloud',
  'apple one': 'apple one',
  // Adobe
  adobe: 'adobe',
  'adobe systems': 'adobe',
  'adobe inc': 'adobe',
  'adobe creative': 'adobe',
  // YouTube
  'youtube premium': 'youtube premium',
  'youtube music': 'youtube music',
  'google youtube': 'youtube premium',
  'google*youtube': 'youtube premium',
  // Microsoft
  microsoft: 'microsoft 365',
  msft: 'microsoft 365',
  'microsoft 365': 'microsoft 365',
  'office 365': 'microsoft 365',
  xbox: 'xbox',
  'xbox game pass': 'xbox game pass',
  'xbox live': 'xbox live',
  // Google
  'google one': 'google one',
  'google storage': 'google one',
  'google play': 'google play',
  'google*': 'google services',
  // HBO
  'hbo max': 'hbo max',
  hbo: 'hbo max',
  max: 'hbo max',
};

/**
 * Patterns to strip from merchant names during normalization.
 * Applied in order.
 */
const MERCHANT_STRIP_PATTERNS: RegExp[] = [
  /\s*#\d+$/, // Store numbers: "Planet Fitness #1234"
  /\s*store\s*\d+$/i, // "Store 123"
  /\s*-\s*\d+$/, // "Merchant - 1234"
  /\s+\d{4,}$/, // Trailing long numbers
  /\*[a-z0-9]+$/i, // "GOOGLE*YOUTUBE" -> strip *YOUTUBE handled separately
  /\s+(inc|llc|ltd|co|corp|corporation|gmbh|ag|plc|lp|sa|sarl|srl|bv|nv)\.?$/i,
  /\s+(subscription|membership|monthly|annual|premium|basic|pro|plus|service)$/i,
  /\s+(payment|billing|bill|recurring|auto-pay|autopay)$/i,
  /\.com$/i,
  /[®™©]/g,
];

/**
 * Normalize a raw merchant name for grouping purposes.
 * Strips store numbers, suffixes, normalizes case, handles common variations.
 */
export function normalizeMerchantName(raw: string): string {
  let name = raw.trim();

  // Handle ALLCAPS names from bank feeds: "NETFLIX.COM" -> "netflix.com"
  name = name.toLowerCase();

  // Handle asterisk-separated names: "GOOGLE*YOUTUBE PREMIUM" -> "youtube premium"
  if (name.includes('*')) {
    const parts = name.split('*');
    // Use the part after asterisk as it's usually more specific
    name = parts.at(-1)?.trim() ?? name;
  }

  // Apply stripping patterns
  for (const pattern of MERCHANT_STRIP_PATTERNS) {
    name = name.replace(pattern, '');
  }

  // Remove extra whitespace
  name = name.replace(/\s+/g, ' ').trim();

  // Remove leading/trailing special characters
  name = name.replace(/^[^a-z0-9]+|[^a-z0-9+]+$/gi, '').trim();

  return name;
}

/**
 * Normalize a merchant name to a known service identifier.
 * Used for duplicate detection across name variants.
 */
export function normalizeServiceName(merchantName: string): string {
  const normalized = normalizeMerchantName(merchantName);

  // Direct match in known services
  if (KNOWN_SERVICES[normalized]) {
    return KNOWN_SERVICES[normalized];
  }

  // Check if the normalized name contains a known service key
  for (const [key, service] of Object.entries(KNOWN_SERVICES)) {
    if (key.endsWith('*')) {
      // Wildcard match: "google*" matches "google play", "google one", etc.
      const prefix = key.slice(0, -1);
      if (normalized.startsWith(prefix)) {
        return service;
      }
    }
    if (normalized === key || normalized.includes(key)) {
      return service;
    }
  }

  // Check if any known service key contains our normalized name (for short names)
  for (const [key, service] of Object.entries(KNOWN_SERVICES)) {
    if (key.includes(normalized) && normalized.length >= 4) {
      return service;
    }
  }

  // Fallback: strip remaining common suffixes
  return normalized
    .replace(/\s+(inc|llc|ltd|co|corp|subscription|membership)\.?$/i, '')
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Assign a subscription category based on merchant name keywords.
 */
export function assignSubscriptionCategory(merchantName: string): SubscriptionCategory {
  const normalized = merchantName.toLowerCase().trim();

  for (const [keyword, category] of CATEGORY_KEYWORDS) {
    if (normalized === keyword || normalized.includes(keyword) || keyword.includes(normalized)) {
      return category;
    }
  }

  return 'other';
}

/** True when the normalized name is itself a listed alias (not merely a substring of one). */
export function isKnownServiceAlias(normalizedName: string): boolean {
  return Object.prototype.hasOwnProperty.call(KNOWN_SERVICES, normalizedName);
}

export interface MerchantMatch {
  /** Stable identifier shared by every spelling of the merchant. */
  canonicalName: string;
  subscriptionCategory: SubscriptionCategory;
  /** Where this merchant files in the user's own category tree, if known. */
  userCategory: CategoryPath | null;
  cancellation: CancellationCatalogEntry | null;
}

export function lookupMerchant(rawName: string): MerchantMatch {
  const subscriptionCategory = assignSubscriptionCategory(rawName);
  const spending = MERCHANT_DATABASE[normalizeMerchantName(rawName)];

  return {
    canonicalName: normalizeServiceName(rawName),
    subscriptionCategory,
    userCategory: spending ?? SUBSCRIPTION_CATEGORY_TO_USER_CATEGORY[subscriptionCategory],
    cancellation: findCancellationEntry(rawName),
  };
}
