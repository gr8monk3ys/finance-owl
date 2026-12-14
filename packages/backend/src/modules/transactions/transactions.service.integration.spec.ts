import { BadRequestException, NotFoundException } from '@nestjs/common';
import { fromPartial } from '@total-typescript/shoehorn';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CacheService } from '../../common/cache/cache.service';
import * as schema from '../../database/schema';
import { createTestDatabase, fixtures, type TestDatabase } from '../../testing/test-database';
import { AutoCategorizationService } from '../categories/auto-categorization.service';
import { CategorizationEngineService } from '../categories/categorization.service';
import { TransactionsService } from './transactions.service';

describe('TransactionsService against Postgres', () => {
  let t: TestDatabase;
  let make: ReturnType<typeof fixtures>;
  let service: TransactionsService;
  // Redis is the external boundary here; the cache is only told to forget.
  const cache = fromPartial<CacheService>({ delPattern: vi.fn().mockResolvedValue(0) });

  beforeAll(async () => {
    t = await createTestDatabase();
    make = fixtures(t.db);
    service = new TransactionsService(
      t.db,
      cache,
      new AutoCategorizationService(t.db, new CategorizationEngineService()),
    );
  });
  afterAll(() => t.close());
  beforeEach(() => {
    vi.mocked(cache.delPattern).mockClear();
  });

  async function userWithAccount() {
    const user = await make.user();
    const account = await make.account(user.id, { name: 'Checking', type: 'checking' });
    return { user, account };
  }

  describe('findAll', () => {
    it('returns the user’s transactions newest first with account and category details', async () => {
      const { user, account } = await userWithAccount();
      const other = await make.user();
      const otherAccount = await make.account(other.id);
      const food = await make.category(user.id, { name: 'Food', color: '#f00', icon: 'fork' });
      await make.transaction(user.id, account.id, { name: 'older', date: '2026-02-01' });
      await make.transaction(user.id, account.id, {
        name: 'newer',
        date: '2026-02-10',
        categoryId: food.id,
        amount: 42.5,
      });
      await make.transaction(other.id, otherAccount.id, { name: 'not mine' });

      const result = await service.findAll(user.id, {});

      expect(result.data.map((tx) => tx.name)).toEqual(['newer', 'older']);
      expect(result.data[0]).toMatchObject({
        accountName: 'Checking',
        accountType: 'checking',
        categoryName: 'Food',
        categoryColor: '#f00',
        categoryIcon: 'fork',
      });
      expect(result.data[1]).toMatchObject({ categoryName: null });
      expect(result.meta).toMatchObject({ total: 2, page: 1 });
    });

    it('pages through results and caps the page size at 100', async () => {
      const { user, account } = await userWithAccount();
      for (let day = 1; day <= 5; day++) {
        await make.transaction(user.id, account.id, { name: `t${day}`, date: `2026-03-0${day}` });
      }

      const second = await service.findAll(user.id, { page: 2, limit: 2 });
      expect(second.data.map((tx) => tx.name)).toEqual(['t3', 't2']);
      expect(second.meta).toMatchObject({ total: 5, page: 2, limit: 2, totalPages: 3 });

      const capped = await service.findAll(user.id, { limit: 1000 });
      expect(capped.meta.limit).toBe(100);
      expect(capped.data).toHaveLength(5);
    });

    it('filters by account, category, date range, amount range and pending', async () => {
      const { user, account } = await userWithAccount();
      const savings = await make.account(user.id, { name: 'Savings' });
      const food = await make.category(user.id);
      await make.transaction(user.id, account.id, { name: 'a', date: '2026-01-05', amount: 10 });
      await make.transaction(user.id, account.id, {
        name: 'b',
        date: '2026-01-15',
        amount: 50,
        categoryId: food.id,
      });
      await make.transaction(user.id, savings.id, {
        name: 'c',
        date: '2026-01-25',
        amount: 90,
        pending: true,
      });
      const names = async (filters: Parameters<TransactionsService['findAll']>[1]) =>
        (await service.findAll(user.id, filters)).data.map((tx) => tx.name).sort();

      expect(await names({ accountId: savings.id })).toEqual(['c']);
      expect(await names({ categoryId: food.id })).toEqual(['b']);
      expect(await names({ startDate: '2026-01-10', endDate: '2026-01-20' })).toEqual(['b']);
      expect(await names({ minAmount: 50 })).toEqual(['b', 'c']);
      expect(await names({ maxAmount: 50 })).toEqual(['a', 'b']);
      expect(await names({ pending: true })).toEqual(['c']);
      expect(await names({ pending: false })).toEqual(['a', 'b']);
    });

    it('searches name, merchant and description regardless of case, within the user’s own data', async () => {
      const { user, account } = await userWithAccount();
      const other = await make.user();
      const otherAccount = await make.account(other.id);
      await make.transaction(user.id, account.id, { name: 'Weekly Groceries' });
      await make.transaction(user.id, account.id, {
        name: 'x',
        merchantName: 'Trader Joes GROCERY',
      });
      await make.transaction(user.id, account.id, {
        name: 'y',
        description: 'groceries for party',
      });
      await make.transaction(user.id, account.id, { name: 'Rent' });
      await make.transaction(other.id, otherAccount.id, { name: 'Groceries of someone else' });

      const result = await service.findAll(user.id, { search: 'grocer' });

      expect(result.data.map((tx) => tx.name).sort()).toEqual(['Weekly Groceries', 'x', 'y']);
      expect(result.meta.total).toBe(3);
    });

    it('treats % and _ in a search as literal text', async () => {
      const { user, account } = await userWithAccount();
      await make.transaction(user.id, account.id, { name: '100% cotton' });
      await make.transaction(user.id, account.id, { name: '100 cotton' });

      const result = await service.findAll(user.id, { search: '100%' });

      expect(result.data.map((tx) => tx.name)).toEqual(['100% cotton']);
    });

    it('returns an empty page when nothing matches', async () => {
      const { user } = await userWithAccount();

      const result = await service.findAll(user.id, {});

      expect(result.data).toEqual([]);
      expect(result.meta.total).toBe(0);
    });
  });

  describe('findById', () => {
    it('returns the transaction with its account and category', async () => {
      const { user, account } = await userWithAccount();
      const tx = await make.transaction(user.id, account.id, { name: 'Coffee Shop' });

      const result = await service.findById(user.id, tx.id);

      expect(result).toMatchObject({ id: tx.id, name: 'Coffee Shop', accountName: 'Checking' });
    });

    it('throws NotFound for a missing transaction or another user’s', async () => {
      const { user, account } = await userWithAccount();
      const other = await make.user();
      const tx = await make.transaction(user.id, account.id);

      await expect(service.findById(user.id, 'non-existent')).rejects.toThrow(NotFoundException);
      await expect(service.findById(other.id, tx.id)).rejects.toThrow(NotFoundException);
    });
  });

  describe('createManual', () => {
    const base = { name: 'Coffee', date: '2026-02-10', amount: 4.5 };

    it('stores a manual transaction with the given category as source "manual"', async () => {
      const { user, account } = await userWithAccount();
      const food = await make.category(user.id);

      const created = await service.createManual(user.id, {
        ...base,
        accountId: account.id,
        categoryId: food.id,
        merchantName: 'Bean There',
        notes: 'treat',
      });

      const [stored] = await t.db
        .select()
        .from(schema.transactions)
        .where(eq(schema.transactions.id, created.id));
      expect(stored).toMatchObject({
        userId: user.id,
        accountId: account.id,
        categoryId: food.id,
        categorizationSource: 'manual',
        isManual: true,
        pending: false,
        amount: '4.5000',
        merchantName: 'Bean There',
        notes: 'treat',
      });
    });

    it('defaults to not pending and leaves an unknown merchant uncategorised', async () => {
      const { user, account } = await userWithAccount();

      const created = await service.createManual(user.id, {
        ...base,
        name: 'zzz totally unknown merchant string qqq',
        accountId: account.id,
      });

      expect(created).toMatchObject({
        pending: false,
        categoryId: null,
        categorizationSource: null,
      });
    });

    it('categorizes a known merchant from the user’s own categories', async () => {
      const { user, account } = await userWithAccount();
      const entertainment = await make.category(user.id, { name: 'Entertainment' });

      const created = await service.createManual(user.id, {
        ...base,
        name: 'Monthly billing',
        merchantName: 'Netflix',
        accountId: account.id,
      });

      expect(created.categoryId).toBe(entertainment.id);
      expect(created.categorizationSource).not.toBeNull();
      const [stored] = await t.db
        .select({ categoryId: schema.transactions.categoryId })
        .from(schema.transactions)
        .where(eq(schema.transactions.id, created.id));
      expect(stored!.categoryId).toBe(entertainment.id);
    });

    it('stores a zero or negative amount unchanged', async () => {
      const { user, account } = await userWithAccount();

      const zero = await service.createManual(user.id, {
        ...base,
        amount: 0,
        accountId: account.id,
      });
      const refund = await service.createManual(user.id, {
        ...base,
        amount: -120.25,
        accountId: account.id,
      });

      expect(zero.amount).toBe('0.0000');
      expect(refund.amount).toBe('-120.2500');
    });

    it('rejects an account that is not the user’s and stores nothing', async () => {
      const { user } = await userWithAccount();
      const other = await make.user();
      const theirs = await make.account(other.id);

      await expect(
        service.createManual(user.id, { ...base, accountId: theirs.id }),
      ).rejects.toThrow(new BadRequestException('Account not found'));
      expect(
        await t.db
          .select()
          .from(schema.transactions)
          .where(eq(schema.transactions.userId, user.id)),
      ).toEqual([]);
    });

    it('rejects another user’s category but accepts a system category', async () => {
      const { user, account } = await userWithAccount();
      const other = await make.user();
      const theirs = await make.category(other.id);
      const system = await make.category(null);

      await expect(
        service.createManual(user.id, { ...base, accountId: account.id, categoryId: theirs.id }),
      ).rejects.toThrow(new BadRequestException('Category not found'));
      await expect(
        service.createManual(user.id, { ...base, accountId: account.id, categoryId: system.id }),
      ).resolves.toMatchObject({ categoryId: system.id });
    });

    it('clears the user’s analytics caches', async () => {
      const { user, account } = await userWithAccount();

      await service.createManual(user.id, { ...base, accountId: account.id });

      expect(cache.delPattern).toHaveBeenCalledWith(`analytics:${user.id}:*`);
      expect(cache.delPattern).toHaveBeenCalledWith(`financial-health:${user.id}:*`);
    });
  });

  describe('update', () => {
    it('changes the notes and name and nothing else', async () => {
      const { user, account } = await userWithAccount();
      const tx = await make.transaction(user.id, account.id, { name: 'old', notes: null });

      const updated = await service.update(user.id, tx.id, { notes: 'Updated note', name: 'new' });

      expect(updated).toMatchObject({ notes: 'Updated note', name: 'new', amount: '10.0000' });
      expect(cache.delPattern).toHaveBeenCalledWith(`analytics:${user.id}:*`);
    });

    it('records a correction when the category changes, and marks the source as user', async () => {
      const { user, account } = await userWithAccount();
      const from = await make.category(user.id);
      const to = await make.category(user.id);
      const tx = await make.transaction(user.id, account.id, {
        name: 'Corner Cafe',
        merchantName: 'Cafe',
        categoryId: from.id,
      });

      const updated = await service.update(user.id, tx.id, { categoryId: to.id });

      expect(updated).toMatchObject({ categoryId: to.id, categorizationSource: 'user' });
      const corrections = await t.db
        .select()
        .from(schema.categorizationCorrections)
        .where(eq(schema.categorizationCorrections.userId, user.id));
      expect(corrections).toEqual([
        expect.objectContaining({
          merchantName: 'Cafe',
          description: 'Corner Cafe',
          fromCategoryId: from.id,
          toCategoryId: to.id,
        }),
      ]);
    });

    it('records no correction when the category is set for the first time or unchanged', async () => {
      const { user, account } = await userWithAccount();
      const food = await make.category(user.id);
      const uncategorised = await make.transaction(user.id, account.id);
      const categorised = await make.transaction(user.id, account.id, { categoryId: food.id });

      await service.update(user.id, uncategorised.id, { categoryId: food.id });
      await service.update(user.id, categorised.id, { categoryId: food.id });

      expect(
        await t.db
          .select()
          .from(schema.categorizationCorrections)
          .where(eq(schema.categorizationCorrections.userId, user.id)),
      ).toEqual([]);
    });

    it('throws NotFound for an unknown or another user’s transaction and changes nothing', async () => {
      const { user, account } = await userWithAccount();
      const other = await make.user();
      const tx = await make.transaction(user.id, account.id, { notes: 'mine' });

      await expect(service.update(user.id, 'non-existent', { notes: 'x' })).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.update(other.id, tx.id, { notes: 'x' })).rejects.toThrow(
        NotFoundException,
      );
      expect((await service.findById(user.id, tx.id)).notes).toBe('mine');
    });
  });

  describe('remove', () => {
    it('deletes a manual transaction and clears caches', async () => {
      const { user, account } = await userWithAccount();
      const tx = await make.transaction(user.id, account.id, { isManual: true });

      await service.remove(user.id, tx.id);

      await expect(service.findById(user.id, tx.id)).rejects.toThrow(NotFoundException);
      expect(cache.delPattern).toHaveBeenCalledWith(`analytics:${user.id}:*`);
    });

    it('refuses to delete a synced (non-manual) transaction', async () => {
      const { user, account } = await userWithAccount();
      const tx = await make.transaction(user.id, account.id, { isManual: false });

      await expect(service.remove(user.id, tx.id)).rejects.toThrow(
        new NotFoundException('Can only delete manual transactions'),
      );
      expect(await service.findById(user.id, tx.id)).toBeDefined();
    });

    it('throws NotFound for an unknown or another user’s transaction', async () => {
      const { user, account } = await userWithAccount();
      const other = await make.user();
      const tx = await make.transaction(user.id, account.id, { isManual: true });

      await expect(service.remove(user.id, 'non-existent')).rejects.toThrow(NotFoundException);
      await expect(service.remove(other.id, tx.id)).rejects.toThrow(NotFoundException);
      expect(await service.findById(user.id, tx.id)).toBeDefined();
    });
  });
});
