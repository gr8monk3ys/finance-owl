import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const PACKAGES = fileURLToPath(new URL('../../../..', import.meta.url));

function sourceFiles(dir: string, suffix: RegExp): string[] {
  return readdirSync(`${PACKAGES}/${dir}`, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && suffix.test(e.name) && !/\.(test|spec)\./.test(e.name))
    .map((e) => `${e.parentPath}/${e.name}`);
}

/** Every `@Controller` base + method decorator, as `GET /a/:id`. */
function backendRoutes(): string[] {
  return sourceFiles('backend/src', /\.controller\.ts$/).flatMap((file) => {
    const src = readFileSync(file, 'utf8');
    const base = /@Controller\(\s*(?:'([^']*)')?\s*\)/.exec(src)?.[1] ?? '';
    return [...src.matchAll(/@(Get|Post|Put|Patch|Delete)\(\s*(?:'([^']*)')?\s*\)/g)].map(
      (m) => `${m[1]?.toUpperCase()} /${[base, m[2]].filter(Boolean).join('/')}`,
    );
  });
}

/** True when `path` fits `route` segment by segment, `:param` matching anything. */
function fits(path: string, route: string): boolean {
  const [a, b] = [path.split('/'), route.split('/')];
  return a.length === b.length && b.every((seg, i) => seg.startsWith(':') || seg === a[i]);
}

/** Reads a string literal at `start`; `${...}` becomes a NUL. Null when it is not a literal. */
function readLiteral(src: string, start: number): string | null {
  const quote = src[start];
  if (quote !== "'" && quote !== '"' && quote !== '`') return null;
  let out = '';
  let depth = 0;
  for (let i = start + 1; i < src.length; i++) {
    if (depth === 0 && src[i] === quote) return out;
    if (depth === 0 && quote === '`' && src.startsWith('${', i)) {
      depth = 1;
      i++;
      out += '\0';
    } else if (depth > 0) {
      if (src[i] === '{') depth++;
      if (src[i] === '}') depth--;
    } else {
      out += src[i];
    }
  }
  return null;
}

/** The source of a call's arguments, from just after its `(` to the matching `)`. */
function callArguments(src: string, start: number): string {
  let depth = 1;
  let i = start;
  for (; i < src.length && depth > 0; i++) {
    if (src[i] === '(') depth++;
    if (src[i] === ')') depth--;
  }
  return src.slice(start, i - 1);
}

/** Path-only form: no query string, a whole-segment `${...}` is `x`, a glued one is a query suffix. */
function normalize(raw: string): string {
  return raw
    .replace(/\?.*/s, '')
    .replace(/([^/])\0/g, '$1')
    .replace(/\0/g, 'x');
}

interface Call {
  file: string;
  method: string;
  /** Null when the path is not a string literal, so no check can follow it. */
  path: string | null;
}

/** `api('/x', { method })` and `fetch(`${API_URL}/api/x`, { method })` in the web app. */
function webCalls(): Call[] {
  return sourceFiles('frontend/src', /\.(ts|svelte)$/).flatMap((file) => {
    const src = readFileSync(file, 'utf8');
    return [...src.matchAll(/(?<!function )\b(api|fetch)\(\s*/g)].flatMap((m) => {
      const start = m.index + m[0].length;
      const literal = readLiteral(src, start);
      if (m[1] === 'fetch' && !literal?.startsWith('\0/api/')) return [];
      const args = callArguments(src, start);
      return {
        file: file.slice(PACKAGES.length),
        method: /\bmethod:\s*'([A-Z]+)'/.exec(args)?.[1] ?? 'GET',
        path: literal && normalize(literal.replace(/^\0\/api/, '')),
      };
    });
  });
}

/** `client.get<T>('/x')` and `performFetch<T>('POST', '/x')` in the mobile app. */
function mobileCalls(): Call[] {
  return ['mobile/src', 'mobile/app']
    .flatMap((dir) => sourceFiles(dir, /\.tsx?$/))
    .flatMap((file) => {
      const src = readFileSync(file, 'utf8');
      const verbs = /\bclient\.(get|post|put|patch|delete)(?:<[^()]*?>)?\(\s*/g;
      const raw = /\bperformFetch(?:<[^()]*?>)?\(\s*'([A-Z]+)',\s*/g;
      return [...src.matchAll(verbs), ...src.matchAll(raw)].map((m) => {
        const literal = readLiteral(src, m.index + m[0].length);
        return {
          file: file.slice(PACKAGES.length),
          method: (m[1] ?? '').toUpperCase(),
          path: literal && normalize(literal),
        };
      });
    });
}

describe('client calls match backend routes', () => {
  const routes = backendRoutes();
  const web = webCalls();
  const mobile = mobileCalls();
  const calls = [...web, ...mobile];

  it('finds all three sides', () => {
    expect(existsSync(`${PACKAGES}/backend/src`)).toBe(true);
    expect(routes.length).toBeGreaterThan(100);
    expect(web.length).toBeGreaterThan(80);
    expect(mobile.length).toBeGreaterThan(10);
  });

  it('spells every path as a literal, so this check can follow it', () => {
    expect(calls.filter((c) => c.path === null).map((c) => c.file)).toEqual([]);
  });

  it('calls only a method and path the backend has', () => {
    const missing = calls
      .filter((c) => c.path !== null && !routes.some((r) => fits(`${c.method} ${c.path}`, r)))
      .map((c) => `${c.file}: ${c.method} ${c.path}`);
    expect(
      missing,
      'These calls hit a route no backend controller defines, so they 404 at runtime. ' +
        'Call a route that exists, add the backend route, or remove the call.',
    ).toEqual([]);
  });
});
