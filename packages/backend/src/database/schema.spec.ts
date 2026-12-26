import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getTableColumns, is } from 'drizzle-orm';
import { PgTable, getTableConfig } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import * as schema from './schema';

const SRC = join(__dirname, '..');
const SNAPSHOTS = join(SRC, '..', 'drizzle', 'meta');

const tables = Object.values(schema).filter((value) => is(value, PgTable));

describe('database schema', () => {
  // Postgres sends numeric as a string. `.$type<number>()` only silences the compiler, so every
  // balance and amount reached the apps as "12.3400" and rendered as "--".
  it('reads every numeric column as a number', () => {
    const columns = tables.flatMap((table) =>
      Object.values(getTableColumns(table)).filter((c) => c.getSQLType().startsWith('numeric')),
    );
    expect(columns.length).toBeGreaterThan(15);

    const strings = columns
      .filter((column) => column.mapFromDriverValue('12.3400') !== 12.34)
      .map((column) => `${getTableConfig(column.table).name}.${column.name}`);
    expect(strings, "declare these with numeric(..., { mode: 'number' })").toEqual([]);
  });

  // A table the schema index does not export is invisible to drizzle-kit, which then generates a
  // migration that drops it. That is how 0002 dropped data_deletion_requests.
  it('has every table the code declares in the latest migration', () => {
    const declared = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'))
      .flatMap((file) =>
        [...readFileSync(join(SRC, file), 'utf8').matchAll(/pgTable\(\s*'(\w+)'/g)].map(
          (m) => m[1] ?? '',
        ),
      );
    const latest = readdirSync(SNAPSHOTS)
      .filter((file) => file.endsWith('_snapshot.json'))
      .sort()
      .at(-1);
    const migrated = (
      JSON.parse(readFileSync(join(SNAPSHOTS, latest ?? ''), 'utf8')) as { tables: object }
    ).tables;

    expect(declared.length).toBeGreaterThan(30);
    expect(declared.filter((name) => !(`public.${name}` in migrated))).toEqual([]);
  });
});
