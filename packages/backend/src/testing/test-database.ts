import { randomUUID } from 'crypto';
import * as path from 'path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import * as schema from '../database/schema';
import type { DrizzleDB } from '../database/database.module';

const ADMIN_URL =
  process.env.TEST_DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/finance_owl_test';

export interface TestDatabase {
  db: DrizzleDB;
  pool: Pool;
  /** Drops the database. Call from `afterAll`. */
  close(): Promise<void>;
}

/**
 * A fresh, fully migrated Postgres database owned by one spec file, so files
 * running in parallel never see each other's rows. Service specs exercise the
 * real queries against it instead of scripting the query builder.
 */
export async function createTestDatabase(): Promise<TestDatabase> {
  const name = `finance_owl_test_${randomUUID().replaceAll('-', '')}`;
  const admin = new Pool({ connectionString: ADMIN_URL });
  await admin.query(`CREATE DATABASE ${name}`);

  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;
  const pool = new Pool({ connectionString: url.toString() });
  const db = drizzle(pool, { schema });
  await migrate(db, { migrationsFolder: path.resolve(__dirname, '../../drizzle') });

  return {
    db,
    pool,
    async close() {
      await pool.end();
      await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);
      await admin.end();
    },
  };
}

/** Minimal valid rows. Override only what the test is about. */
export function fixtures(db: DrizzleDB) {
  let seq = 0;
  const next = () => ++seq;

  return {
    async user(overrides: Partial<typeof schema.users.$inferInsert> = {}) {
      const n = next();
      const [row] = await db
        .insert(schema.users)
        .values({
          email: `user${n}-${randomUUID()}@example.test`,
          name: `User ${n}`,
          passwordHash: 'x',
          ...overrides,
        })
        .returning();
      return row!;
    },
    async account(userId: string, overrides: Partial<typeof schema.accounts.$inferInsert> = {}) {
      const [row] = await db
        .insert(schema.accounts)
        .values({ userId, name: `Account ${next()}`, type: 'checking', ...overrides })
        .returning();
      return row!;
    },
    async category(
      userId: string | null,
      overrides: Partial<typeof schema.categories.$inferInsert> = {},
    ) {
      const [row] = await db
        .insert(schema.categories)
        .values({ userId, name: `Category ${next()}`, ...overrides })
        .returning();
      return row!;
    },
    async transaction(
      userId: string,
      accountId: string,
      overrides: Partial<typeof schema.transactions.$inferInsert> = {},
    ) {
      const [row] = await db
        .insert(schema.transactions)
        .values({
          userId,
          accountId,
          amount: 10,
          name: `Transaction ${next()}`,
          date: new Date().toISOString().slice(0, 10),
          ...overrides,
        })
        .returning();
      return row!;
    },
  };
}
