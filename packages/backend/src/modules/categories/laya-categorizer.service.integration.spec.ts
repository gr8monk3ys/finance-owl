import type { ConfigService } from '@nestjs/config';
import { fromAny, fromPartial } from '@total-typescript/shoehorn';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as schema from '../../database/schema';
import { createTestDatabase, fixtures, type TestDatabase } from '../../testing/test-database';
import { CacheService } from '../../common/cache/cache.service';
import { ImportService } from '../import/import.service';
import { TransactionsService } from '../transactions/transactions.service';
import { AutoCategorizationService } from './auto-categorization.service';
import { CategorizationEngineService } from './categorization.service';
import { LayaCategorizerService } from './laya-categorizer.service';

function config(values: Record<string, string | undefined>) {
  return fromPartial<ConfigService>({
    get: ((key: string) => values[key]) as ConfigService['get'],
  });
}

function layaReply(choice: string, confidence: number, ok = true) {
  return {
    ok,
    json: async () => ({ answers: { category: { choice, answer_confidence: confidence } } }),
  };
}

describe('laya categorization against Postgres', () => {
  let t: TestDatabase;
  let make: ReturnType<typeof fixtures>;
  // laya-serve is an external HTTP service: it is faked at fetch, never at the database.
  const fetchMock = vi.fn();

  beforeAll(async () => {
    t = await createTestDatabase();
    make = fixtures(t.db);
  });
  afterAll(() => t.close());

  beforeEach(async () => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    await t.db.delete(schema.categories);
  });
  afterEach(() => vi.unstubAllGlobals());

  const laya = (values: Record<string, string | undefined> = { LAYA_URL: 'http://laya.test' }) =>
    new LayaCategorizerService(t.db, config(values));

  async function userWithCategories() {
    const user = await make.user();
    const food = await make.category(user.id, { name: 'Food & Dining' });
    const travel = await make.category(user.id, { name: 'Travel' });
    return { user, food, travel };
  }

  describe('LayaCategorizerService', () => {
    it('is disabled and never calls out when LAYA_URL is unset', async () => {
      const { user } = await userWithCategories();
      const service = laya({});

      expect(service.enabled).toBe(false);
      expect(await service.suggest(user.id, { name: 'UBER TRIP' })).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('asks one choice question over the user and system categories and maps the answer to an id', async () => {
      const { user, food } = await userWithCategories();
      await make.category(null, { name: 'Food & Dining' });
      await make.category(null, { name: 'Utilities' });
      const other = await make.user();
      await make.category(other.id, { name: 'Other users secret category' });
      fetchMock.mockResolvedValue(layaReply('Food & Dining', 0.9));

      const result = await laya({
        LAYA_URL: 'http://laya.test:8000/',
        LAYA_API_KEY: 'secret',
      }).suggest(user.id, {
        name: 'SQ *BLUE BOTTLE',
        merchantName: 'Blue Bottle Coffee',
        amount: 6.5,
      });

      // The user's own "Food & Dining" wins over the system default of the same name.
      expect(result).toEqual({
        categoryId: food.id,
        categoryName: 'Food & Dining',
        confidence: 0.9,
      });
      const [url, init] = fetchMock.mock.calls[0] ?? [];
      expect(url).toBe('http://laya.test:8000/v1/systemone');
      expect(init.headers.Authorization).toBe('Bearer secret');
      const body = JSON.parse(init.body) as {
        state: string;
        questions: { category: { type: string; criteria: object } };
      };
      expect(body.state).toContain('Blue Bottle Coffee');
      expect(body.questions.category.type).toBe('choice');
      expect(Object.keys(body.questions.category.criteria).sort()).toEqual([
        'Food & Dining',
        'Travel',
        'Utilities',
      ]);
    });

    it('does not ask when the user has fewer than two categories to choose between', async () => {
      const user = await make.user();
      await make.category(user.id, { name: 'Travel' });

      expect(await laya().suggest(user.id, { name: 'DELTA AIR' })).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('returns nothing below the confidence floor', async () => {
      const { user } = await userWithCategories();
      fetchMock.mockResolvedValue(layaReply('Travel', 0.75));

      const service = laya({ LAYA_URL: 'http://laya.test', LAYA_CATEGORIZE_MIN_CONFIDENCE: '0.8' });

      expect(await service.suggest(user.id, { name: 'DELTA AIR' })).toBeNull();
    });

    it('returns nothing for an answer outside the options, an error status or a network failure', async () => {
      const { user } = await userWithCategories();
      const service = laya();

      fetchMock.mockResolvedValueOnce(layaReply('Groceries', 0.99));
      expect(await service.suggest(user.id, { name: 'x' })).toBeNull();

      fetchMock.mockResolvedValueOnce(layaReply('Travel', 0.99, false));
      expect(await service.suggest(user.id, { name: 'x' })).toBeNull();

      fetchMock.mockRejectedValueOnce(new Error('ECONNREFUSED'));
      expect(await service.suggest(user.id, { name: 'x' })).toBeNull();
    });
  });

  describe('wiring into transactions and imports', () => {
    const cache = fromPartial<CacheService>({
      delPattern: vi.fn().mockResolvedValue(0),
      del: vi.fn(),
    });
    const auto = () => new AutoCategorizationService(t.db, new CategorizationEngineService());
    // A name the rule-based engine cannot categorize, so laya is the fallback.
    const UNKNOWN = 'QQQ UNKNOWN VENDOR 1234';

    it('createManual stores a laya suggestion as source "ai" when no category is given', async () => {
      const { user, travel } = await userWithCategories();
      const account = await make.account(user.id);
      fetchMock.mockResolvedValue(layaReply('Travel', 0.9));
      const service = new TransactionsService(t.db, cache, auto(), laya());

      const result = await service.createManual(user.id, {
        accountId: account.id,
        amount: 120,
        name: UNKNOWN,
        date: '2026-09-01',
      });

      expect(result).toMatchObject({ categoryId: travel.id, categorizationSource: 'ai' });
      const [stored] = await t.db
        .select()
        .from(schema.transactions)
        .where(eq(schema.transactions.id, result.id));
      expect(stored).toMatchObject({ categoryId: travel.id, categorizationSource: 'ai' });
    });

    it('createManual never asks laya when the client chose a category', async () => {
      const { user, food } = await userWithCategories();
      const account = await make.account(user.id);
      const service = new TransactionsService(t.db, cache, auto(), laya());

      const result = await service.createManual(user.id, {
        accountId: account.id,
        amount: 5,
        name: UNKNOWN,
        categoryId: food.id,
        date: '2026-09-01',
      });

      expect(fetchMock).not.toHaveBeenCalled();
      expect(result).toMatchObject({ categoryId: food.id, categorizationSource: 'manual' });
    });

    it('executeImport asks once per merchant and tags the rows it categorised', async () => {
      const { user, travel } = await userWithCategories();
      const account = await make.account(user.id);
      fetchMock.mockResolvedValue(layaReply('Travel', 0.9));
      const service = new ImportService(t.db, laya());

      await service.executeImport(
        user.id,
        [
          { date: '2026-09-01', name: 'QQQ VENDOR 123', amount: 120, merchantName: 'Qqq Vendor' },
          { date: '2026-09-02', name: 'QQQ VENDOR 456', amount: 80, merchantName: 'Qqq Vendor' },
        ],
        account.id,
        fromAny({ skipDuplicates: true }),
        'statement.csv',
        'csv',
      );

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const rows = await t.db
        .select()
        .from(schema.transactions)
        .where(eq(schema.transactions.accountId, account.id));
      expect(rows).toHaveLength(2);
      for (const row of rows) {
        expect(row).toMatchObject({ categoryId: travel.id, categorizationSource: 'ai' });
      }
    });

    it('executeImport leaves rows uncategorised when laya is disabled', async () => {
      const { user } = await userWithCategories();
      const account = await make.account(user.id);
      const service = new ImportService(t.db, laya({}));

      await service.executeImport(
        user.id,
        [{ date: '2026-09-01', name: UNKNOWN, amount: 4.5 }],
        account.id,
        fromAny({ skipDuplicates: true }),
        'statement.csv',
        'csv',
      );

      expect(fetchMock).not.toHaveBeenCalled();
      const [row] = await t.db
        .select()
        .from(schema.transactions)
        .where(eq(schema.transactions.accountId, account.id));
      expect(row?.categoryId).toBeNull();
    });
  });
});
