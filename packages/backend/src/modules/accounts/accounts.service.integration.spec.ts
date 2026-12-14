import { ConfigService } from '@nestjs/config';
import { NotFoundException } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CacheService } from '../../common/cache/cache.service';
import * as schema from '../../database/schema';
import { createTestDatabase, fixtures, type TestDatabase } from '../../testing/test-database';
import { AccountsService } from './accounts.service';

describe('AccountsService against Postgres', () => {
  let t: TestDatabase;
  let cache: CacheService;
  let service: AccountsService;
  let make: ReturnType<typeof fixtures>;

  beforeAll(async () => {
    t = await createTestDatabase();
    make = fixtures(t.db);
    // No Redis configured, so this is the real CacheService in its in-memory mode.
    cache = new CacheService(new ConfigService({}));
    await cache.onModuleInit();
    service = new AccountsService(t.db, cache);
  });
  afterAll(async () => {
    await cache.onModuleDestroy();
    await t.close();
  });

  const rowsOf = (userId: string) =>
    t.db.select().from(schema.accounts).where(eq(schema.accounts.userId, userId));

  describe('findAll', () => {
    it('returns only the caller accounts, ordered by institution then name', async () => {
      const user = await make.user();
      const other = await make.user();
      await make.account(user.id, { name: 'B', institutionName: 'Zeta Bank' });
      await make.account(user.id, { name: 'Z', institutionName: 'Alpha Bank' });
      await make.account(user.id, { name: 'A', institutionName: 'Alpha Bank' });
      await make.account(other.id, { name: 'Not mine' });

      const result = await service.findAll(user.id);

      expect(result.map((a) => a.name)).toEqual(['A', 'Z', 'B']);
    });

    it('returns an empty array when the user has no accounts', async () => {
      const user = await make.user();
      expect(await service.findAll(user.id)).toEqual([]);
    });
  });

  describe('findById', () => {
    it('returns the account', async () => {
      const user = await make.user();
      const account = await make.account(user.id, { name: 'My Checking' });
      expect(await service.findById(user.id, account.id)).toMatchObject({
        id: account.id,
        name: 'My Checking',
      });
    });

    it('throws NotFoundException for an unknown id', async () => {
      const user = await make.user();
      await expect(
        service.findById(user.id, '00000000-0000-0000-0000-000000000000'),
      ).rejects.toThrow(NotFoundException);
    });

    it('does not reveal an account that belongs to another user', async () => {
      const owner = await make.user();
      const stranger = await make.user();
      const account = await make.account(owner.id);
      await expect(service.findById(stranger.id, account.id)).rejects.toThrow(NotFoundException);
    });
  });

  describe('createManual', () => {
    it('stores a manual account with the given fields', async () => {
      const user = await make.user();

      const created = await service.createManual(user.id, {
        name: 'Savings Account',
        type: 'savings',
        institutionName: 'Credit Union',
        balance: 10000,
        currency: 'EUR',
      });

      const [stored] = await rowsOf(user.id);
      expect(stored).toMatchObject({
        id: created.id,
        name: 'Savings Account',
        type: 'savings',
        institutionName: 'Credit Union',
        currency: 'EUR',
        isManual: true,
      });
      expect(Number(stored!.currentBalance)).toBe(10000);
    });

    it('defaults to a zero balance, USD and no institution', async () => {
      const user = await make.user();

      await service.createManual(user.id, { name: 'Cash', type: 'other' });

      const [stored] = await rowsOf(user.id);
      expect(Number(stored!.currentBalance)).toBe(0);
      expect(stored).toMatchObject({ currency: 'USD', institutionName: null });
    });
  });

  describe('update', () => {
    it('changes the account and bumps updatedAt', async () => {
      const user = await make.user();
      const account = await make.account(user.id, { name: 'Old' });

      const updated = await service.update(user.id, account.id, { name: 'Renamed' });

      expect(updated?.name).toBe('Renamed');
      const [stored] = await rowsOf(user.id);
      expect(stored!.name).toBe('Renamed');
      expect(stored!.updatedAt.getTime()).toBeGreaterThanOrEqual(account.updatedAt.getTime());
    });

    it('can hide an account', async () => {
      const user = await make.user();
      const account = await make.account(user.id);

      await service.update(user.id, account.id, { isHidden: true });

      expect((await rowsOf(user.id))[0]!.isHidden).toBe(true);
    });

    it('throws NotFoundException and changes nothing for another user account', async () => {
      const owner = await make.user();
      const stranger = await make.user();
      const account = await make.account(owner.id, { name: 'Mine' });

      await expect(service.update(stranger.id, account.id, { name: 'Taken' })).rejects.toThrow(
        NotFoundException,
      );

      expect((await rowsOf(owner.id))[0]!.name).toBe('Mine');
    });
  });

  describe('remove', () => {
    it('deletes a manual account', async () => {
      const user = await make.user();
      const account = await make.account(user.id, { isManual: true });

      await service.remove(user.id, account.id);

      expect(await rowsOf(user.id)).toEqual([]);
    });

    it('refuses to delete a linked account and keeps it', async () => {
      const user = await make.user();
      const account = await make.account(user.id, { isManual: false });

      await expect(service.remove(user.id, account.id)).rejects.toThrow(
        'Cannot delete a linked account. Unlink the institution instead.',
      );

      expect(await rowsOf(user.id)).toHaveLength(1);
    });

    it('throws NotFoundException for an unknown account', async () => {
      const user = await make.user();
      await expect(service.remove(user.id, '00000000-0000-0000-0000-000000000000')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('getNetWorth', () => {
    it('adds assets and subtracts liabilities (credit card, loan, mortgage)', async () => {
      const user = await make.user();
      await make.account(user.id, { type: 'checking', currentBalance: 5000 });
      await make.account(user.id, { type: 'savings', currentBalance: 10000 });
      await make.account(user.id, { type: 'credit_card', currentBalance: -2000 });
      await make.account(user.id, { type: 'loan', currentBalance: 1000 });
      await make.account(user.id, { type: 'mortgage', currentBalance: -200000 });

      expect(await service.getNetWorth(user.id)).toEqual({
        assets: 15000,
        liabilities: 203000,
        netWorth: -188000,
        accountCount: 5,
      });
    });

    it('ignores hidden accounts', async () => {
      const user = await make.user();
      await make.account(user.id, { type: 'checking', currentBalance: 100 });
      await make.account(user.id, { type: 'checking', currentBalance: 999, isHidden: true });

      expect(await service.getNetWorth(user.id)).toMatchObject({ assets: 100, accountCount: 1 });
    });

    it('treats an account with no balance as zero', async () => {
      const user = await make.user();
      // current_balance is nullable: a linked account may not have reported one yet
      const account = await make.account(user.id);
      await t.db
        .update(schema.accounts)
        .set({ currentBalance: sql`null` })
        .where(eq(schema.accounts.id, account.id));

      expect(await service.getNetWorth(user.id)).toEqual({
        assets: 0,
        liabilities: 0,
        netWorth: 0,
        accountCount: 1,
      });
    });

    it('is zero for a user with no accounts', async () => {
      const user = await make.user();
      expect(await service.getNetWorth(user.id)).toEqual({
        assets: 0,
        liabilities: 0,
        netWorth: 0,
        accountCount: 0,
      });
    });

    it('serves a cached value until an account change invalidates it', async () => {
      const user = await make.user();
      const account = await make.account(user.id, { type: 'checking', currentBalance: 100 });
      expect((await service.getNetWorth(user.id)).assets).toBe(100);

      // Changed behind the service's back: the cached figure stays.
      await t.db
        .update(schema.accounts)
        .set({ currentBalance: 500 })
        .where(eq(schema.accounts.id, account.id));
      expect((await service.getNetWorth(user.id)).assets).toBe(100);

      await service.update(user.id, account.id, { name: 'Touched' });
      expect((await service.getNetWorth(user.id)).assets).toBe(500);
    });
  });
});
