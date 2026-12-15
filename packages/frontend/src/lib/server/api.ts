import { error } from '@sveltejs/kit';

export const API_URL = process.env.API_URL || 'http://localhost:4000';
const REQUEST_TIMEOUT_MS = 30_000;
const MAX_RETRIES = 1;
const RETRY_DELAY_MS = 1_000;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** The backend has no such route (Nest answers `Cannot GET /api/...`), as opposed to a missing record. */
export function isRouteMissing(err: unknown): boolean {
  return err instanceof ApiError && err.status === 404 && /^Cannot [A-Z]+ \//.test(err.message);
}

/** For a loader's per-call `.catch`: use `fallback` for any failure except a missing route. */
export function fallbackUnlessMissing<T>(fallback: T) {
  return (err: unknown): T => {
    if (isRouteMissing(err)) throw err;
    return fallback;
  };
}

/** For a loader's outer `catch`: turn a missing route into the "not available yet" error page. */
export function failWhenRouteMissing(err: unknown): void {
  if (isRouteMissing(err)) error(501, 'This feature is not available yet.');
}

/**
 * The message of a failed response. The backend answers most errors with JSON,
 * but a route it does not have gets Express's HTML page (`<pre>Cannot GET /api/...</pre>`).
 */
async function errorMessage(res: Response): Promise<string> {
  const text = await res.text().catch(() => '');
  try {
    const message = (JSON.parse(text) as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  } catch {
    const pre = /<pre>([^<]+)<\/pre>/.exec(text);
    if (pre?.[1]) return pre[1].trim();
  }
  return `API error: ${res.status}`;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function api(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    accessToken?: string | null;
    rawText?: boolean;
  } = {},
) {
  const { method = 'GET', body, accessToken, rawText = false } = options;

  // Callers interpolate user-supplied ids into paths. Reject anything that
  // could traverse to a different backend endpoint after URL normalization
  // (`..` segments, encoded traversal, CR/LF header-splitting attempts).
  if (/(^|\/)\.\.(\/|$)|%2e%2e|%2f|%5c|[\r\n]|\\/i.test(path)) {
    throw new Error('Invalid API path');
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`;
  }

  const fetchOptions: RequestInit = {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  };

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const res = await fetch(`${API_URL}/api${path}`, fetchOptions);

      if (!res.ok) {
        // Retry on server errors (5xx)
        if (res.status >= 500 && attempt < MAX_RETRIES) {
          lastError = new ApiError(`API error: ${res.status}`, res.status);
          await sleep(RETRY_DELAY_MS);
          continue;
        }

        throw new ApiError(await errorMessage(res), res.status);
      }

      if (rawText) {
        return res.text();
      }

      const contentType = res.headers.get('content-type');
      if (contentType?.includes('application/json')) {
        return res.json();
      }

      return null;
    } catch (err) {
      if (err instanceof Error && err.name === 'TimeoutError') {
        throw new Error('Request timed out');
      }

      if (attempt >= MAX_RETRIES || (err instanceof ApiError && err.status < 500)) {
        throw err;
      }

      lastError = err instanceof Error ? err : new Error(String(err));
      await sleep(RETRY_DELAY_MS);
    }
  }

  throw lastError || new Error('Request failed');
}
