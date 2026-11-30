// Scrubs every event, span and breadcrumb before it leaves for Sentry, so
// credentials and account details never reach it even when an integration or
// a setExtra call attaches them. The frontend (client and server hooks) and the
// backend pass these as beforeSend, beforeSendSpan and beforeBreadcrumb of
// every Sentry.init. SDK 11 streams spans by default and skips
// beforeSendTransaction then, so span names and attributes go through
// beforeSendSpan. No Sentry import: the types are structural so this package
// stays dependency-free.

const FILTERED = '[Filtered]';
const SECRET_KEY =
  /token|password|secret|authorization|cookie|otp|api[-_]?key|encryption[-_]?key|account[-_]?number|routing[-_]?number|ssn|social[-_]?security|card[-_]?number|cvv/i;
// Any key ending in "code" (otpCode, verificationCode, reset_code) is masked,
// except response and error codes, which are diagnostics, not credentials.
// The exemption covers only *code keys: token_error_code is still a token.
const CODE_KEY = /code$/i;
const DIAGNOSTIC_CODE_KEY = /(^|[._-])(status|error)[_.-]?code$/i;
const isSecretKey = (key: string) =>
  SECRET_KEY.test(key) || (CODE_KEY.test(key) && !DIAGNOSTIC_CODE_KEY.test(key));
const SECRET_HEADERS = new Set(['authorization', 'cookie', 'set-cookie']);
// Query parameters that carry credentials: OAuth code/state, access, refresh
// and reset tokens, API keys.
// A secret name may follow ?, & or = (a=b=token=S). Its whole value is masked
// up to the next &, #, whitespace or quote, so = and ? inside a token
// (token=ab=cd) are masked too; non-secret values are never consumed, which
// is what lets a nested ?token= or =token= inside them be found.
const SECRET_PARAM =
  /(^|[?&=])([\w.-]*(?:token|code|state|secret|password|key|sig|ticket|jwt|handshake|signature))=[^&#\s"']*/gi;
// A percent-encoded query value (next=%2Freset%3Ftoken%3DS, or a bare value
// from a query_string object) is decoded and scrubbed again; it is re-encoded
// only when that finds a secret.
const ENCODED_VALUE = /(^|=)([^&#\s=]*%[0-9a-f]{2}[^&#\s]*)/gi;
// Longer strings are cut before scrubbing so a hostile value cannot make it slow.
const MAX_STRING_LENGTH = 8192;
// Encoded values nested deeper than this are masked instead of decoded again.
const MAX_DECODE_DEPTH = 3;

/** Replaces the values of credential-bearing query parameters in a URL, query string or message. */
export function scrubUrl(url: string): string {
  return scrubString(truncate(url), 0);
}

/** Cuts long strings, never inside a %XX escape, so the cut cannot split one. */
function truncate(url: string): string {
  if (url.length <= MAX_STRING_LENGTH) return url;
  let cut = MAX_STRING_LENGTH;
  const escape = url.lastIndexOf('%', cut - 1);
  if (escape >= cut - 2) cut = escape;
  return `${url.slice(0, cut)}…[truncated]`;
}

function scrubString(text: string, depth: number): string {
  return text
    .replace(SECRET_PARAM, `$1$2=${FILTERED}`)
    .replace(ENCODED_VALUE, (match, lead: string, value: string) => {
      const decoded = decode(value);
      if (decoded === value) return match;
      if (depth >= MAX_DECODE_DEPTH) return lead + FILTERED;
      const scrubbed = scrubString(decoded, depth + 1);
      return scrubbed === decoded ? match : lead + encodeURIComponent(scrubbed);
    });
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch (error) {
    if (!(error instanceof URIError)) throw error;
    // One malformed escape (%E0, or a cut-off %3) must not hide the rest:
    // decode every valid %XX on its own and leave only the broken ones.
    return value.replace(/%[0-9a-f]{2}/gi, (escape) => {
      try {
        return decodeURIComponent(escape);
      } catch {
        return escape;
      }
    });
  }
}

// Error's name, message and stack are not enumerable; keep them in the copy.
function ownEntries(value: object): [string, unknown][] {
  const entries = Object.entries(value);
  if (!(value instanceof Error)) return entries;
  return [['name', value.name], ['message', value.message], ['stack', value.stack], ...entries];
}

/**
 * Copies a value, masking secret-named keys and scrubbing URLs in every string.
 * Any other object, class instances and Errors included, is copied from its own
 * enumerable entries (a Map or Set comes out empty), so nothing slips through
 * by not being a plain object.
 * `ancestors` stops cycles: breadcrumb data can be anything the app logged.
 */
function scrubValue(value: unknown, ancestors = new WeakSet<object>()): unknown {
  if (typeof value === 'string') return scrubUrl(value);
  if (!value || typeof value !== 'object' || value instanceof Date || value instanceof RegExp) {
    return value;
  }
  if (ancestors.has(value)) return '[Circular]';
  ancestors.add(value);
  const copy = Array.isArray(value)
    ? value.map((v) => scrubValue(v, ancestors))
    : Object.fromEntries(
        ownEntries(value).map(([key, v]) => [
          key,
          isSecretKey(key) ? FILTERED : scrubValue(v, ancestors),
        ]),
      );
  ancestors.delete(value);
  return copy;
}

// Query parameter names whose values are credentials, for the object and
// [key, value] forms of request.query_string.
const SECRET_QUERY_KEY = /^(token|code|secret|password|key|sig|signature)$/i;

const isSecretQueryKey = (key: unknown) =>
  typeof key === 'string' && (SECRET_QUERY_KEY.test(key) || isSecretKey(key));

/** request.query_string can be a string, an object or [key, value] pairs. */
function scrubQuery(query: unknown): unknown {
  if (typeof query === 'string') return scrubUrl(query);
  if (Array.isArray(query)) {
    return query.map((pair) =>
      Array.isArray(pair) && isSecretQueryKey(pair[0]) ? [pair[0], FILTERED] : pair,
    );
  }
  if (query && typeof query === 'object') {
    return Object.fromEntries(
      Object.entries(query).map(([key, v]) => [key, isSecretQueryKey(key) ? FILTERED : v]),
    );
  }
  return query;
}

interface ScrubbableEvent {
  request?: {
    data?: unknown;
    cookies?: unknown;
    headers?: Record<string, string>;
    query_string?: unknown;
  };
}

// The three hooks fail closed: if scrubbing throws (a getter that throws, a
// structure too deep to copy), they send only fields that cannot carry a
// secret instead of the original.

export function scrubEvent<T extends object>(event: T): T {
  try {
    return scrubEventFields(event);
  } catch {
    return redactedEvent(event) as T;
  }
}

function scrubEventFields<T extends object>(event: T): T {
  const request = (event as ScrubbableEvent).request;
  if (request) {
    delete request.data;
    delete request.cookies;
    if (request.query_string !== undefined) request.query_string = scrubQuery(request.query_string);
    for (const name of Object.keys(request.headers ?? {})) {
      if (SECRET_HEADERS.has(name.toLowerCase())) delete request.headers?.[name];
    }
  }
  return scrubValue(event) as T;
}

interface MinimalEventSource {
  platform?: unknown;
  release?: unknown;
  environment?: unknown;
  exception?: { values?: { type?: unknown }[] };
}

function redactedEvent(event: object) {
  const { platform, release, environment, exception } = event as MinimalEventSource;
  const types = exception?.values?.map((v) => ({ type: v.type }));
  return { platform, release, environment, ...(types ? { exception: { values: types } } : {}) };
}

export function scrubSpan<T extends object>(span: T): T {
  try {
    return scrubValue(span) as T;
  } catch {
    const {
      trace_id,
      parent_span_id,
      span_id,
      start_timestamp,
      end_timestamp,
      status,
      is_segment,
    } = span as Record<string, unknown>;
    const ids = {
      trace_id,
      parent_span_id,
      span_id,
      start_timestamp,
      end_timestamp,
      status,
      is_segment,
    };
    return { ...ids, name: FILTERED, attributes: {} } as T;
  }
}

export function scrubBreadcrumb<T extends object>(breadcrumb: T): T {
  try {
    return scrubValue(breadcrumb) as T;
  } catch {
    const { timestamp, category, level } = breadcrumb as Record<string, unknown>;
    return { timestamp, category, level, message: FILTERED } as T;
  }
}
