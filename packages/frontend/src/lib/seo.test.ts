import { describe, expect, it } from 'vitest';
import { PLANS } from '@finance-owl/shared';
import {
  AI_CRAWLERS,
  HOSTED_SITE_URL,
  PRIVATE_PATHS,
  canonicalOrigin,
  robotsTxt,
  structuredData,
} from './seo';

describe('canonicalOrigin', () => {
  it('uses PUBLIC_SITE_URL when it names a real host', () => {
    expect(canonicalOrigin('https://money.example.org', new URL('https://other.example/x'))).toBe(
      'https://money.example.org',
    );
  });

  it('sends both hosted twins to the one lscaturchio.xyz host', () => {
    for (const host of ['finance-owl.vivancedata.com', 'finance-owl.lscaturchio.xyz']) {
      expect(canonicalOrigin('http://localhost:3000', new URL(`https://${host}/terms`))).toBe(
        HOSTED_SITE_URL,
      );
    }
    expect(HOSTED_SITE_URL).toBe('https://finance-owl.lscaturchio.xyz');
  });

  it("keeps a self-hosted instance's own origin when PUBLIC_SITE_URL is unset", () => {
    expect(canonicalOrigin('http://localhost:3000', new URL('https://owl.home.lan/'))).toBe(
      'https://owl.home.lan',
    );
  });
});

describe('robotsTxt', () => {
  const txt = robotsTxt('https://finance-owl.lscaturchio.xyz');

  it('allows everyone on the public pages and keeps them out of the private ones', () => {
    expect(txt).toMatch(/^User-agent: \*\nAllow: \/\n/);
    for (const path of ['/api/', '/auth/', '/onboarding']) expect(PRIVATE_PATHS).toContain(path);
  });

  it('names each AI search bot in a group that repeats the Disallow lines', () => {
    for (const bot of ['OAI-SearchBot', 'Claude-SearchBot', 'PerplexityBot', 'Google-Extended']) {
      expect(AI_CRAWLERS).toContain(bot);
      expect(txt).toContain(`User-agent: ${bot}\n`);
    }
    const disallows = txt.match(/^Disallow: .+$/gm) ?? [];
    expect(disallows).toHaveLength(PRIVATE_PATHS.length * 2);
  });

  it('points at the sitemap on the canonical host', () => {
    expect(txt.trimEnd().endsWith('Sitemap: https://finance-owl.lscaturchio.xyz/sitemap.xml')).toBe(
      true,
    );
  });
});

describe('structuredData', () => {
  const graph = structuredData('https://finance-owl.lscaturchio.xyz')['@graph'];
  const app = graph.find((node) => node['@type'] === 'WebApplication') as Record<string, unknown>;

  it('offers each plan at the price billing charges', () => {
    const offers = app.offers as { name: string; price: string }[];
    expect(offers.map((o) => o.price)).toEqual([
      String(PLANS.free.monthlyPrice),
      String(PLANS.pro.monthlyPrice),
      String(PLANS.premium.monthlyPrice),
    ]);
    expect(offers[0]?.price).toBe('0');
  });

  it('credits Lorenzo through the shared Person entity', () => {
    expect(app.creator).toEqual({ '@id': 'https://lscaturchio.xyz/#person' });
    expect(graph.some((node) => node['@id'] === 'https://lscaturchio.xyz/#person')).toBe(true);
    expect(app.url).toBe('https://finance-owl.lscaturchio.xyz/');
  });
});
