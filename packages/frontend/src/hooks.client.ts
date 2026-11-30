import * as Sentry from '@sentry/sveltekit';
import { PUBLIC_SENTRY_DSN, PUBLIC_SENTRY_RELEASE } from '$app/env/public';
import { scrubBreadcrumb, scrubEvent, scrubSpan } from '@finance-owl/shared';

const dsn = PUBLIC_SENTRY_DSN;

if (dsn) {
  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    release: PUBLIC_SENTRY_RELEASE || undefined,

    // Performance monitoring - conservative sampling
    tracesSampleRate: import.meta.env.MODE === 'production' ? 0.1 : 1.0,

    integrations: [Sentry.browserTracingIntegration()],

    dataCollection: { userInfo: false, cookies: false, httpBodies: [] },
    beforeSend: scrubEvent,
    beforeSendSpan: scrubSpan,
    beforeBreadcrumb: scrubBreadcrumb,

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
