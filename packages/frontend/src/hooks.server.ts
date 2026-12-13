import { sequence, type Handle } from '@sveltejs/kit/hooks';
import { redirect } from '@sveltejs/kit';
import * as Sentry from '@sentry/sveltekit';
import { scrubBreadcrumb, scrubEvent, scrubSpan } from '@finance-owl/shared';
import { API_URL } from '#lib/server/api.ts';
import { setAuthCookies, type AuthTokens } from '#lib/server/auth.ts';

// Initialize Sentry on the server side (optional - only if DSN is provided)
const sentryDsn = process.env.PUBLIC_SENTRY_DSN;
if (sentryDsn) {
  Sentry.init({
    dsn: sentryDsn,
    environment: process.env.NODE_ENV || 'development',
    release: process.env.PUBLIC_SENTRY_RELEASE || undefined,

    tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,

    // SDK 11 replaced sendDefaultPii with dataCollection: no user info, cookies or bodies.
    dataCollection: { userInfo: false, cookies: false, httpBodies: [] },
    // Replaces the default Http integration so incoming request bodies are never attached.
    integrations: [Sentry.httpIntegration({ maxRequestBodySize: 'none' })],
    beforeSend: scrubEvent,
    beforeSendSpan: scrubSpan,
    beforeBreadcrumb: scrubBreadcrumb,
  });
}

const publicPathPrefixes = [
  '/',
  '/auth/login',
  '/auth/register',
  '/auth/setup',
  '/support',
  '/privacy',
  '/terms',
  '/security',
  '/sitemap.xml',
  '/robots.txt',
  '/.well-known',
];

function isPublicPath(pathname: string) {
  return publicPathPrefixes.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

export const authHandle: Handle = async ({ event, resolve }) => {
  const accessToken = event.cookies.get('access_token');
  const refreshToken = event.cookies.get('refresh_token');

  event.locals.user = null;
  event.locals.accessToken = accessToken ?? null;

  if (accessToken) {
    try {
      const res = await fetch(`${API_URL}/api/auth/me`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      if (res.ok) {
        event.locals.user = await res.json();
      } else if (res.status === 401 && refreshToken) {
        // Try to refresh the token
        const refreshed = await tryRefreshToken(refreshToken);
        if (refreshed) {
          event.locals.user = refreshed.user;
          event.locals.accessToken = refreshed.tokens.accessToken;

          setAuthCookies(event.cookies, refreshed.tokens);
        } else {
          clearAuthCookies(event);
        }
      } else {
        clearAuthCookies(event);
      }
    } catch {
      // API unavailable
      clearAuthCookies(event);
    }
  } else if (refreshToken) {
    // No access token but have refresh token
    const refreshed = await tryRefreshToken(refreshToken);
    if (refreshed) {
      event.locals.user = refreshed.user;
      event.locals.accessToken = refreshed.tokens.accessToken;

      setAuthCookies(event.cookies, refreshed.tokens);
    }
  }

  if (!event.locals.user && !isPublicPath(event.url.pathname)) {
    throw redirect(303, '/auth/login');
  }

  return resolve(event);
};

function clearAuthCookies(event: Parameters<Handle>[0]['event']) {
  event.cookies.delete('access_token', { path: '/' });
  event.cookies.delete('refresh_token', { path: '/' });
}

async function tryRefreshToken(refreshToken: string) {
  try {
    const res = await fetch(`${API_URL}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });

    if (!res.ok) return null;

    const tokens = await res.json();

    // Get user info with new access token
    const meRes = await fetch(`${API_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${tokens.accessToken}` },
    });

    if (!meRes.ok) return null;

    const user = await meRes.json();
    // The whole token payload is carried through, `expiresIn` included, so the
    // cookie lifetime follows the API's JWT_ACCESS_EXPIRY instead of a literal.
    return {
      user,
      tokens: {
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiresIn: tokens.expiresIn,
      } satisfies AuthTokens,
    };
  } catch {
    return null;
  }
}

// Sentry error handler - captures unhandled errors in server hooks.
// Works as a passthrough when Sentry is not initialized.
export const handleError = Sentry.handleErrorWithSentry();

// sentryHandle() traces each request; a passthrough when Sentry is not initialized.
export const handle = sequence(Sentry.sentryHandle(), authHandle);
