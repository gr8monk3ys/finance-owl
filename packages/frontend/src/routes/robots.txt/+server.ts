import { publicSite } from '#lib/config/public.ts';
import { canonicalOrigin, robotsTxt } from '#lib/seo.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ url }) =>
  new Response(robotsTxt(canonicalOrigin(publicSite.siteUrl, url)), {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=0, s-maxage=3600',
    },
  });
