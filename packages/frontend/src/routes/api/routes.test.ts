import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const srcDir = join(import.meta.dirname, '..', '..');
const apiDir = join(srcDir, 'routes', 'api');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(svelte|ts)$/.test(entry.name) && !entry.name.includes('.test.') ? [path] : [];
  });
}

/** True when `segments` resolve to a `+server.ts` under `dir`, letting `[param]` folders match any segment. */
function hasServerRoute(dir: string, segments: string[]): boolean {
  if (segments.length === 0) return existsSync(join(dir, '+server.ts'));
  const [head, ...rest] = segments;
  return readdirSync(dir, { withFileTypes: true }).some(
    (entry) =>
      entry.isDirectory() &&
      (entry.name === head || /^\[.+\]$/.test(entry.name)) &&
      hasServerRoute(join(dir, entry.name), rest),
  );
}

describe('client fetches to /api', () => {
  it('each target a SvelteKit +server.ts route', () => {
    const calls = sourceFiles(srcDir).flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/fetch\(\s*[`'"]\/api\/([^`'"?#]*)/g)].map(
        (match) => ({ file: relative(srcDir, file), path: match[1] ?? '' }),
      ),
    );

    expect(calls.length).toBeGreaterThan(0);
    const missing = calls.filter(
      ({ path }) => !hasServerRoute(apiDir, path.split('/').filter(Boolean)),
    );
    // There is no /api proxy to the backend: call it from a +page.server.ts via api(), or add a +server.ts.
    expect(missing).toEqual([]);
  });
});
