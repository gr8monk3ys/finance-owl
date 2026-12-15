import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('..', import.meta.url));
const ROUTES = `${SRC}routes`;
const STATIC = fileURLToPath(new URL('../../static', import.meta.url));

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile())
    .map((e) => `${e.parentPath}/${e.name}`);
}

/** Every directory with a page or endpoint, as a matcher over URL paths. */
function routes(): { test: (path: string) => boolean }[] {
  const dirs = new Set(
    files(ROUTES)
      .filter((f) => /\/\+(page\.svelte|server\.ts)$/.test(f))
      .map((f) => f.slice(ROUTES.length, f.lastIndexOf('/'))),
  );
  return [...dirs].map((dir) => {
    // Route groups like (app) are not part of the URL.
    const pattern = dir.split('/').filter((s) => s && !/^\(.+\)$/.test(s));
    return {
      test(path: string) {
        const parts = path.split('/').filter(Boolean);
        for (let i = 0; i < pattern.length; i++) {
          const seg = pattern[i] ?? '';
          if (/^\[\.\.\.[^\]]+\]$/.test(seg)) return true; // [...rest] takes the remainder
          const part = parts[i];
          if (part === undefined) return false;
          if (/^\[[^\]]+\]$/.test(seg)) continue; // [param] takes one segment
          if (seg !== part) return false;
        }
        return parts.length === pattern.length;
      },
    };
  });
}

/** Literal site-relative targets of `href`, `goto()` and `redirect()`. */
function links(): { file: string; path: string }[] {
  const found: { file: string; path: string }[] = [];
  const link = /(?:href=|href:\s*|goto\(\s*|redirect\(\s*\d+\s*,\s*)(["'`])(\/[^"'`]*)\1/g;
  for (const file of files(SRC)) {
    if (!/\.(svelte|ts)$/.test(file) || file.endsWith('.test.ts')) continue;
    for (const m of readFileSync(file, 'utf8').matchAll(link)) {
      const target = m[2] ?? '';
      if (/[{$]/.test(target) || target.startsWith('//')) continue;
      found.push({ file: file.slice(SRC.length), path: target.replace(/[?#].*/, '') });
    }
  }
  return found;
}

describe('internal links', () => {
  it('point at a page, an endpoint or a static file that exists', () => {
    const known = routes();
    const all = links();
    expect(all.length).toBeGreaterThan(50);
    const dead = all
      .filter((l) => !known.some((r) => r.test(l.path)) && !existsSync(`${STATIC}${l.path}`))
      .map((l) => `${l.file}: ${l.path}`);
    expect(
      dead,
      'These links lead to a 404: no route under src/routes and no file under static/ has ' +
        'that path. Link to a page that exists, or remove the link.',
    ).toEqual([]);
  });
});
