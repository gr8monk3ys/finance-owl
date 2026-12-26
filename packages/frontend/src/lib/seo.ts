import { DEFAULT_CURRENCY, PLANS, type PlanTier } from '@finance-owl/shared';

/**
 * The hosted instance answers on finance-owl.lscaturchio.xyz and on a vivancedata.com twin.
 * Search engines and AI assistants should see one of them: this one.
 */
export const HOSTED_SITE_URL = 'https://finance-owl.lscaturchio.xyz';
const HOSTED_HOSTS = new Set(['finance-owl.lscaturchio.xyz', 'finance-owl.vivancedata.com']);

const isLocal = (host: string) => host === 'localhost' || host === '127.0.0.1' || host === '[::1]';

/**
 * The origin canonical URLs, the sitemap and robots.txt use. PUBLIC_SITE_URL wins when it is
 * set (it falls back to localhost); otherwise the hosted twins collapse to HOSTED_SITE_URL and
 * a self-hosted instance keeps its own origin.
 */
export function canonicalOrigin(
  configuredSiteUrl: string,
  requestUrl: Pick<URL, 'hostname' | 'origin'>,
): string {
  if (!isLocal(new URL(configuredSiteUrl).hostname)) return configuredSiteUrl;
  if (HOSTED_HOSTS.has(requestUrl.hostname)) return HOSTED_SITE_URL;
  return requestUrl.origin;
}

/** Signed-in, sign-in and API routes. The app pages redirect to /auth/ when signed out. */
export const PRIVATE_PATHS = ['/api/', '/auth/', '/onboarding'];

/** Search and AI answer-engine crawlers, welcomed by name. */
export const AI_CRAWLERS = [
  'OAI-SearchBot',
  'ChatGPT-User',
  'GPTBot',
  'Claude-SearchBot',
  'Claude-User',
  'ClaudeBot',
  'PerplexityBot',
  'Perplexity-User',
  'Google-Extended',
  'Applebot-Extended',
  'Bingbot',
  'DuckAssistBot',
  'Amzn-SearchBot',
  'MistralAI-User',
];

export function robotsTxt(origin: string): string {
  const rules = ['Allow: /', ...PRIVATE_PATHS.map((path) => `Disallow: ${path}`)].join('\n');
  // A bot that matches a named group ignores `*`, so the named group repeats every rule.
  const named = AI_CRAWLERS.map((bot) => `User-agent: ${bot}`).join('\n');
  return `User-agent: *\n${rules}\n\n${named}\n${rules}\n\nSitemap: ${origin}/sitemap.xml\n`;
}

const PERSON = {
  '@type': 'Person',
  '@id': 'https://lscaturchio.xyz/#person',
  name: 'Lorenzo Scaturchio',
  url: 'https://lscaturchio.xyz',
  sameAs: ['https://github.com/gr8monk3ys', 'https://linkedin.com/in/lorenzo-scaturchio'],
};

export const SITE_DESCRIPTION =
  'Finance Owl is a privacy-first personal finance manager: track spending, budgets, savings goals and recurring bills in one place. Start free or self-host it.';

/** schema.org JSON-LD for the home page, with prices read from the PLANS billing enforces. */
export function structuredData(origin: string) {
  const tiers: PlanTier[] = ['free', 'pro', 'premium'];
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication',
        '@id': `${origin}/#app`,
        name: 'Finance Owl',
        description: SITE_DESCRIPTION,
        url: `${origin}/`,
        applicationCategory: 'FinanceApplication',
        operatingSystem: 'Web',
        offers: tiers.map((tier) => ({
          '@type': 'Offer',
          name: `${PLANS[tier].displayName} plan`,
          price: String(PLANS[tier].monthlyPrice),
          priceCurrency: DEFAULT_CURRENCY,
        })),
        creator: { '@id': PERSON['@id'] },
      },
      {
        '@type': 'WebSite',
        '@id': `${origin}/#website`,
        name: 'Finance Owl',
        url: `${origin}/`,
        publisher: { '@id': PERSON['@id'] },
      },
      PERSON,
    ] as Record<string, unknown>[],
  };
}
