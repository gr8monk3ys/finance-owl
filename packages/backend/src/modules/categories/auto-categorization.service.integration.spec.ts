import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as schema from '../../database/schema';
import { createTestDatabase, fixtures, type TestDatabase } from '../../testing/test-database';
import { AutoCategorizationService } from './auto-categorization.service';
import { CategorizationEngineService } from './categorization.service';

describe('AutoCategorizationService against Postgres', () => {
  let t: TestDatabase;
  let service: AutoCategorizationService;
  let make: ReturnType<typeof fixtures>;

  beforeAll(async () => {
    t = await createTestDatabase();
    make = fixtures(t.db);
    service = new AutoCategorizationService(t.db, new CategorizationEngineService());
  });
  afterAll(() => t.close());

  // System categories have no owner, so they would leak between tests.
  beforeEach(async () => {
    await t.db.delete(schema.categories);
  });

  // Netflix matches the merchant database: category "Entertainment", subcategory "Streaming Services".
  const netflix = (userId: string) =>
    service.categorize({ userId, description: 'Monthly billing', merchantName: 'Netflix' });

  it('resolves to the matching child category under the matching parent', async () => {
    const user = await make.user();
    const parent = await make.category(user.id, { name: 'Entertainment' });
    const child = await make.category(user.id, {
      name: 'Streaming Services',
      parentId: parent.id,
    });

    expect(await netflix(user.id)).toEqual({ categoryId: child.id, source: 'rule' });
  });

  it('falls back to the parent category when it has no matching child', async () => {
    const user = await make.user();
    const parent = await make.category(user.id, { name: 'Entertainment' });
    await make.category(user.id, { name: 'Cinema', parentId: parent.id });

    expect(await netflix(user.id)).toEqual({ categoryId: parent.id, source: 'rule' });
  });

  it('uses system categories (no owner) when the user has none of their own', async () => {
    const user = await make.user();
    const parent = await make.category(null, { name: 'Entertainment' });

    expect(await netflix(user.id)).toEqual({ categoryId: parent.id, source: 'rule' });
  });

  it('never resolves to another user’s category', async () => {
    const user = await make.user();
    const other = await make.user();
    await make.category(other.id, { name: 'Entertainment' });

    expect(await netflix(user.id)).toEqual({ categoryId: null, source: null });
  });

  it('returns null when no category row matches the rule', async () => {
    const user = await make.user();
    await make.category(user.id, { name: 'Groceries' });

    expect(await netflix(user.id)).toEqual({ categoryId: null, source: null });
  });

  it('returns null when the engine cannot categorize the description', async () => {
    const user = await make.user();
    await make.category(user.id, { name: 'Entertainment' });

    const result = await service.categorize({
      userId: user.id,
      description: 'zzz totally unknown merchant string qqq',
    });

    expect(result).toEqual({ categoryId: null, source: null });
  });
});
