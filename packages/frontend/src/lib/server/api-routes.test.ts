import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import baseline from './api-routes.baseline.json';

const BACKEND_SRC = fileURLToPath(new URL('../../../../backend/src', import.meta.url));
const FRONTEND_SRC = fileURLToPath(new URL('../..', import.meta.url));

function sourceFiles(dir: string, suffix: string): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && e.name.endsWith(suffix) && !e.name.endsWith('.test.ts'))
    .map((e) => `${e.parentPath}/${e.name}`);
}

/** Every `@Controller` base + method-decorator path, as a regex over `/a/b` paths. */
function backendRoutes(): RegExp[] {
  const routes: RegExp[] = [];
  for (const file of sourceFiles(BACKEND_SRC, '.controller.ts')) {
    const src = readFileSync(file, 'utf8');
    const base = /@Controller\(\s*(?:'([^']*)')?\s*\)/.exec(src)?.[1] ?? '';
    for (const m of src.matchAll(/@(?:Get|Post|Put|Patch|Delete)\(\s*(?:'([^']*)')?\s*\)/g)) {
      const path = `/${[base, m[1] ?? ''].filter(Boolean).join('/')}`.replace(/\/+$/, '');
      routes.push(new RegExp(`^${path.replace(/:[^/]+/g, '[^/]+')}$`));
    }
  }
  return routes;
}

/** Literal first arguments of `api(...)`; `${...}` becomes one path segment. */
function frontendCalls(): { file: string; path: string }[] {
  const calls: { file: string; path: string }[] = [];
  for (const file of sourceFiles(FRONTEND_SRC, '.ts')) {
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/\bapi\(\s*(['"`])/g)) {
      const quote = m[1];
      let raw = '';
      let depth = 0;
      for (let i = (m.index ?? 0) + m[0].length; i < src.length; i++) {
        const ch = src[i];
        if (depth === 0 && quote === '`' && ch === '$' && src[i + 1] === '{') {
          depth++;
          i++;
          raw += '\0';
        } else if (depth > 0) {
          if (ch === '{') depth++;
          if (ch === '}') depth--;
        } else if (ch === quote) {
          break;
        } else {
          raw += ch;
        }
      }
      // A placeholder glued to a segment (`/transactions${query}`) is a query suffix.
      const path = raw
        .replace(/\?.*/, '')
        .replace(/([^/])\0/g, '$1')
        .replace(/\0/g, 'x');
      calls.push({ file: file.slice(FRONTEND_SRC.length), path });
    }
  }
  return calls.filter((c) => c.path.startsWith('/'));
}

const firstSegment = (path: string) => path.split('/')[1] ?? '';

describe('frontend api() calls match backend routes', () => {
  const routes = backendRoutes();
  const calls = frontendCalls();
  const dead = new Set(baseline);
  const livePrefixes = new Set(
    routes.map((r) => (r.source.split('/')[1] ?? '').replace(/\\.*/, '')),
  );

  it('finds both sides', () => {
    expect(routes.length).toBeGreaterThan(100);
    expect(calls.length).toBeGreaterThan(300);
  });

  it('calls only routes the backend has', () => {
    const missing = calls
      .filter((c) => !dead.has(firstSegment(c.path)) && !routes.some((r) => r.test(c.path)))
      .map((c) => `${c.file}: ${c.path}`);
    expect(
      missing,
      'These api() calls hit a route no backend controller defines, so they 404 at runtime. ' +
        'Call a route that exists, or add the backend route. Do not add the prefix to ' +
        'api-routes.baseline.json: that list only shrinks.',
    ).toEqual([]);
  });

  it('baseline lists only prefixes that are still called and still missing', () => {
    const called = new Set(calls.map((c) => firstSegment(c.path)));
    const stale = baseline.filter((p) => !called.has(p) || livePrefixes.has(p));
    expect(
      stale,
      'These prefixes in api-routes.baseline.json are no longer dead calls (the pages were ' +
        'removed or the backend module exists). Delete them from the baseline.',
    ).toEqual([]);
  });
});
