import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const packagesDir = join(import.meta.dirname, '..', '..', '..');
const routesDir = import.meta.dirname;
const staticDir = join(routesDir, '..', '..', 'static');

function sourceFiles(dir: string): string[] {
  return readdirSync(join(packagesDir, dir), { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && /\.(svelte|tsx?)$/.test(e.name) && !/\.(test|spec)\./.test(e.name))
    .map((e) => join(e.parentPath, e.name));
}

/** True when `segments` resolve to a page or endpoint under `dir`; `(group)` folders add no segment. */
function hasRoute(dir: string, segments: string[]): boolean {
  const entries = readdirSync(dir, { withFileTypes: true });
  if (segments.length === 0 && entries.some((e) => /^\+(page\.svelte|server\.ts)$/.test(e.name))) {
    return true;
  }
  const [head, ...rest] = segments;
  return entries.some((e) => {
    if (!e.isDirectory()) return false;
    const child = join(dir, e.name);
    if (/^\(.+\)$/.test(e.name)) return hasRoute(child, segments);
    if (head === undefined) return false;
    return (e.name === head || /^\[.+\]$/.test(e.name)) && hasRoute(child, rest);
  });
}

/** Paths to our own pages, as written in the web app, the mobile app and the backend's emails. */
function links(): { file: string; path: string }[] {
  const patterns: [string, RegExp][] = [
    ['frontend/src', /\bhref=["'](\/[^"']*)/g],
    ['frontend/src', /\bhref(?:=\{|:\s*)["'`](\/[^"'`]*)/g],
    ['frontend/src', /\b(?:goto\(\s*|redirect\(\s*\d+,\s*)["'`](\/[^"'`]*)/g],
    ['mobile/app', /\bopenWebOnlySetting\('[^']*',\s*'(\/[^']*)/g],
    ['mobile/app', /\$\{webUrl\}(\/[^`$]*)/g],
    ['backend/src', /\$\{(?:this\.)?(?:appUrl|frontendUrl)\}(\/[^`"'\s$]*)/g],
    ['backend/src', /'FRONTEND_URL'[^}]*\)\}(\/[^`"'\s$]*)/g],
  ];
  return patterns.flatMap(([dir, pattern]) =>
    sourceFiles(dir).flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(pattern)].map((m) => ({
        file: relative(packagesDir, file),
        path: (m[1] ?? '').replace(/[?#].*/, '').replace(/\$?\{[^}]*\}/g, 'x'),
      })),
    ),
  );
}

describe('links to our own pages', () => {
  it('each open a page that exists', () => {
    const found = links();
    expect(found.length).toBeGreaterThan(50);

    const broken = found.filter(
      ({ path }) =>
        !hasRoute(routesDir, path.split('/').filter(Boolean)) && !existsSync(staticDir + path),
    );
    expect(broken).toEqual([]);
  });
});
