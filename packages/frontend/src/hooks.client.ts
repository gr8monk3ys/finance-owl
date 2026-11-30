import * as Sentry from '@sentry/sveltekit';
import { PUBLIC_SENTRY_DSN, PUBLIC_SENTRY_RELEASE } from '$app/env/public';

const dsn = PUBLIC_SENTRY_DSN;

if (dsn) {
  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    release: PUBLIC_SENTRY_RELEASE || undefined,

    // Performance monitoring - conservative sampling
    tracesSampleRate: import.meta.env.MODE === 'production' ? 0.1 : 1.0,

    integrations: [Sentry.browserTracingIntegration()],

    // Scrub sensitive data before sending
    beforeSend(event) {
      // Remove sensitive request data
      if (event.request) {
        if (event.request.headers) {
          delete event.request.headers.authorization;
          delete event.request.headers.cookie;
        }
        // Don't send request bodies (may contain financial data)
        delete event.request.data;
      }

      // Scrub breadcrumb data for sensitive URLs
      if (event.breadcrumbs) {
        event.breadcrumbs = event.breadcrumbs.map((breadcrumb) => {
          if (breadcrumb.category === 'xhr' || breadcrumb.category === 'fetch') {
            // Redact query params from URLs that might contain tokens
            if (breadcrumb.data?.url) {
              try {
                const url = new URL(breadcrumb.data.url, window.location.origin);
                // Remove any token/key query params
                for (const key of url.searchParams.keys()) {
                  if (/token|key|secret|password/i.test(key)) {
                    url.searchParams.set(key, '[Filtered]');
                  }
                }
                breadcrumb.data.url = url.toString();
              } catch {
                // URL parsing failed, leave as-is
              }
            }
          }
          return breadcrumb;
        });
      }

      return event;
    },

    // Filter noisy or expected errors
    ignoreErrors: [
      // Browser extensions
      'ResizeObserver loop',
      'ResizeObserver loop limit exceeded',
      // Network errors (user offline, etc.)
      'Failed to fetch',
      'NetworkError',
      'Load failed',
      // Navigation aborted
      'AbortError',
      // Chrome extensions
      /^chrome-extension:\/\//,
    ],

    // Only errors from this app's own scripts. The origin, not a fixed domain,
    // because every deploy (Vercel aliases, self-hosted) serves from its own.
    allowUrls: [window.location.origin],
  });
}

// Export handleError regardless of whether Sentry is initialized.
// When Sentry is not initialized, handleErrorWithSentry() returns a
// passthrough handler that doesn't send anything.
export const handleError = Sentry.handleErrorWithSentry();
