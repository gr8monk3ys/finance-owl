import { fromPartial } from '@total-typescript/shoehorn';
import { BadRequestException } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as schema from '../../database/schema';
import { createTestDatabase, fixtures, type TestDatabase } from '../../testing/test-database';
import { AutoCategorizationService } from '../categories/auto-categorization.service';
import { CategorizationEngineService } from '../categories/categorization.service';
import type { LayaCategorizerService } from '../categories/laya-categorizer.service';
import { importHistory } from './import.schema';
import { ImportService, type ImportOptions, type ParsedTransaction } from './import.service';

const keepDuplicates: ImportOptions = { skipDuplicates: false };
const skipDuplicates: ImportOptions = { skipDuplicates: true };

const row = (overrides: Partial<ParsedTransaction> = {}): ParsedTransaction => ({
  date: '2026-01-15',
  name: 'Coffee',
  amount: 4.5,
  ...overrides,
});

describe('ImportService against Postgres', () => {
  let t: TestDatabase;
  let make: ReturnType<typeof fixtures>;
  let auto: AutoCategorizationService;
  let service: ImportService;
  // Laya is an external HTTP categorizer.
  const suggest = vi.fn();
  let layaEnabled = false;
  const laya = fromPartial<LayaCategorizerService>({
    get enabled() {
      return layaEnabled;
    },
    suggest,
  });

  beforeAll(async () => {
    t = await createTestDatabase();
    make = fixtures(t.db);
    auto = new AutoCategorizationService(t.db, new CategorizationEngineService());
    service = new ImportService(t.db, laya, auto);
  });
  afterAll(() => t.close());

  async function setup() {
    suggest.mockReset();
    layaEnabled = false;
    const user = await make.user();
    const account = await make.account(user.id);
    return { user, account };
  }
  const txnsOf = async (accountId: string) =>
    (
      await t.db
        .select()
        .from(schema.transactions)
        .where(eq(schema.transactions.accountId, accountId))
    ).sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
  const historyOf = (userId: string) =>
    t.db.select().from(importHistory).where(eq(importHistory.userId, userId));

  describe('previewImport', () => {
    it('flags rows that match a stored transaction on date, amount and name', async () => {
      const { user, account } = await setup();
      await make.transaction(user.id, account.id, {
        date: '2026-01-15',
        amount: 4.5,
        name: 'Coffee',
      });

      const preview = await service.previewImport(
        user.id,
        [row(), row({ name: 'Other' })],
        account.id,
      );

      expect(preview.map((r) => [r.name, r.isDuplicate, r.selected])).toEqual([
        ['Coffee', true, false],
        ['Other', false, true],
      ]);
    });

    it('compares names case-insensitively and ignoring surrounding spaces', async () => {
      const { user, account } = await setup();
      await make.transaction(user.id, account.id, {
        date: '2026-01-15',
        amount: 4.5,
        name: 'COFFEE SHOP',
      });

      const [preview] = await service.previewImport(
        user.id,
        [row({ name: '  coffee shop ' })],
        account.id,
      );

      expect(preview!.isDuplicate).toBe(true);
    });

    it('does not flag a row with a different amount or date', async () => {
      const { user, account } = await setup();
      await make.transaction(user.id, account.id, {
        date: '2026-01-15',
        amount: 4.5,
        name: 'Coffee',
      });

      const preview = await service.previewImport(
        user.id,
        [row({ amount: 4.51 }), row({ date: '2026-01-16' })],
        account.id,
      );

      expect(preview.map((r) => r.isDuplicate)).toEqual([false, false]);
    });

    it('only compares against the same account of the same user', async () => {
      const { user, account } = await setup();
      const otherAccount = await make.account(user.id);
      const stranger = await make.user();
      const strangerAccount = await make.account(stranger.id);
      await make.transaction(user.id, otherAccount.id, row());
      await make.transaction(stranger.id, strangerAccount.id, row());

      const [preview] = await service.previewImport(user.id, [row()], account.id);

      expect(preview!.isDuplicate).toBe(false);
    });

    it('numbers the rows and passes parsed fields through', async () => {
      const { user, account } = await setup();

      const preview = await service.previewImport(
        user.id,
        [row({ name: 'A', memo: 'm' }), row({ name: 'B' }), row({ name: 'C' })],
        account.id,
      );

      expect(preview.map((r) => r.rowIndex)).toEqual([0, 1, 2]);
      expect(preview[0]).toMatchObject({ name: 'A', memo: 'm', selected: true });
    });
  });

  describe('executeImport', () => {
    it('stores each row as a settled manual transaction and returns the counts', async () => {
      const { user, account } = await setup();

      const result = await service.executeImport(
        user.id,
        [
          row({ merchantName: 'Cafe', memo: 'latte' }),
          row({ date: '2026-01-16', name: 'Lunch', amount: -12 }),
        ],
        account.id,
        keepDuplicates,
        'jan.csv',
        'csv',
      );

      expect(result).toEqual({
        importedCount: 2,
        skippedCount: 0,
        duplicateCount: 0,
        totalRows: 2,
      });
      const [first, second] = await txnsOf(account.id);
      expect(first).toMatchObject({
        userId: user.id,
        name: 'Coffee',
        merchantName: 'Cafe',
        description: 'latte',
        date: '2026-01-15',
        pending: false,
        isManual: true,
        notes: 'Imported',
        categoryId: null,
        categorizationSource: null,
      });
      expect(Number(first!.amount)).toBe(4.5);
      expect(Number(second!.amount)).toBe(-12);
    });

    it('records the OFX FITID in the notes', async () => {
      const { user, account } = await setup();

      await service.executeImport(
        user.id,
        [row({ fitId: 'FIT-9' })],
        account.id,
        keepDuplicates,
        'a.ofx',
        'ofx',
      );

      expect((await txnsOf(account.id))[0]!.notes).toBe('Imported (FITID: FIT-9)');
    });

    it('skips rows already stored when skipDuplicates is on', async () => {
      const { user, account } = await setup();
      await make.transaction(user.id, account.id, row());

      const result = await service.executeImport(
        user.id,
        [row(), row({ name: 'New' })],
        account.id,
        skipDuplicates,
        'a.csv',
        'csv',
      );

      expect(result).toEqual({
        importedCount: 1,
        skippedCount: 1,
        duplicateCount: 1,
        totalRows: 2,
      });
      expect((await txnsOf(account.id)).map((r) => r.name)).toEqual(['Coffee', 'New']);
    });

    it('imports rows already stored when skipDuplicates is off, and still counts them', async () => {
      const { user, account } = await setup();
      await make.transaction(user.id, account.id, row());

      const result = await service.executeImport(
        user.id,
        [row()],
        account.id,
        keepDuplicates,
        'a.csv',
        'csv',
      );

      expect(result).toEqual({
        importedCount: 1,
        skippedCount: 0,
        duplicateCount: 1,
        totalRows: 1,
      });
      expect(await txnsOf(account.id)).toHaveLength(2);
    });

    it('treats a repeat of a row inside the same file as a duplicate', async () => {
      const { user, account } = await setup();

      const result = await service.executeImport(
        user.id,
        [row(), row(), row({ name: 'coffee ' })],
        account.id,
        skipDuplicates,
        'a.csv',
        'csv',
      );

      expect(result).toEqual({
        importedCount: 1,
        skippedCount: 2,
        duplicateCount: 2,
        totalRows: 3,
      });
      expect(await txnsOf(account.id)).toHaveLength(1);
    });

    it('imports the same file twice only once when skipping duplicates', async () => {
      const { user, account } = await setup();
      const file = [row(), row({ date: '2026-01-16', name: 'Lunch', amount: 12.25 })];

      await service.executeImport(user.id, file, account.id, skipDuplicates, 'a.csv', 'csv');
      const second = await service.executeImport(
        user.id,
        file,
        account.id,
        skipDuplicates,
        'a.csv',
        'csv',
      );

      expect(second).toEqual({
        importedCount: 0,
        skippedCount: 2,
        duplicateCount: 2,
        totalRows: 2,
      });
      expect(await txnsOf(account.id)).toHaveLength(2);
    });

    it('rejects an account that is missing or belongs to another user, and records nothing', async () => {
      const { user, account } = await setup();
      const stranger = await make.user();

      await expect(
        service.executeImport(stranger.id, [row()], account.id, keepDuplicates, 'a.csv', 'csv'),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.executeImport(user.id, [row()], 'missing-account', keepDuplicates, 'a.csv', 'csv'),
      ).rejects.toThrow(BadRequestException);

      expect(await txnsOf(account.id)).toEqual([]);
      expect(await historyOf(stranger.id)).toEqual([]);
    });

    it('imports an empty list and still records the history entry', async () => {
      const { user, account } = await setup();

      const result = await service.executeImport(
        user.id,
        [],
        account.id,
        keepDuplicates,
        'empty.csv',
        'csv',
      );

      expect(result).toEqual({
        importedCount: 0,
        skippedCount: 0,
        duplicateCount: 0,
        totalRows: 0,
      });
      expect(await historyOf(user.id)).toHaveLength(1);
    });

    it('counts a row the database rejects as skipped and keeps importing the rest', async () => {
      const { user, account } = await setup();

      const result = await service.executeImport(
        user.id,
        [row({ name: 'Too big', amount: 1e20 }), row({ name: 'Fine', amount: 2 })],
        account.id,
        keepDuplicates,
        'a.csv',
        'csv',
      );

      expect(result).toMatchObject({ importedCount: 1, skippedCount: 1 });
      expect((await txnsOf(account.id)).map((r) => r.name)).toEqual(['Fine']);
    });

    it('writes the history entry with the file, the counts and the column mapping as JSON', async () => {
      const { user, account } = await setup();
      const mapping = { date: 0, description: 1, amount: 2, category: 3 };
      await make.transaction(user.id, account.id, row());

      await service.executeImport(
        user.id,
        [row(), row({ name: 'New' })],
        account.id,
        skipDuplicates,
        'bank.csv',
        'csv',
        mapping,
      );

      const [entry] = await historyOf(user.id);
      expect(entry).toMatchObject({
        accountId: account.id,
        fileName: 'bank.csv',
        fileType: 'csv',
        totalRows: 2,
        importedCount: 1,
        skippedCount: 1,
        duplicateCount: 1,
      });
      expect(JSON.parse(entry!.columnMapping!)).toEqual(mapping);
    });

    it('leaves the column mapping empty when none was used', async () => {
      const { user, account } = await setup();

      await service.executeImport(user.id, [row()], account.id, keepDuplicates, 'a.ofx', 'ofx');

      expect((await historyOf(user.id))[0]!.columnMapping).toBeNull();
    });

    describe('categorization', () => {
      async function coffeeCategories(userId: string) {
        const parent = await make.category(userId, { name: 'Food & Drink' });
        const child = await make.category(userId, { name: 'Coffee Shops', parentId: parent.id });
        return child;
      }

      it('stores the category the rule engine picks, with source "rule"', async () => {
        const { user, account } = await setup();
        const coffee = await coffeeCategories(user.id);

        await service.executeImport(
          user.id,
          [row({ name: 'STARBUCKS #123', merchantName: 'Starbucks' })],
          account.id,
          keepDuplicates,
          'a.csv',
          'csv',
        );

        expect((await txnsOf(account.id))[0]).toMatchObject({
          categoryId: coffee.id,
          categorizationSource: 'rule',
        });
      });

      it('leaves a row uncategorized when no rule matches and Laya is off', async () => {
        const { user, account } = await setup();
        await coffeeCategories(user.id);

        await service.executeImport(
          user.id,
          [row({ name: 'OBSCURE SHOP 42' })],
          account.id,
          keepDuplicates,
          'a.csv',
          'csv',
        );

        expect((await txnsOf(account.id))[0]).toMatchObject({
          categoryId: null,
          categorizationSource: null,
        });
        expect(suggest).not.toHaveBeenCalled();
      });

      it('asks Laya only for rows the rule engine could not categorize, and stores its answer as "ai"', async () => {
        const { user, account } = await setup();
        const coffee = await coffeeCategories(user.id);
        const aiCategory = await make.category(user.id, { name: 'Misc' });
        layaEnabled = true;
        suggest.mockResolvedValue({ categoryId: aiCategory.id, categoryName: 'Misc' });

        await service.executeImport(
          user.id,
          [
            row({ name: 'STARBUCKS #1', merchantName: 'Starbucks' }),
            row({ name: 'OBSCURE SHOP 42', date: '2026-01-16' }),
          ],
          account.id,
          keepDuplicates,
          'a.csv',
          'csv',
        );

        expect(suggest).toHaveBeenCalledTimes(1);
        expect(suggest).toHaveBeenCalledWith(
          user.id,
          expect.objectContaining({ name: 'OBSCURE SHOP 42' }),
        );
        const stored = await txnsOf(account.id);
        expect(stored.map((r) => [r.name, r.categoryId, r.categorizationSource])).toEqual([
          ['STARBUCKS #1', coffee.id, 'rule'],
          ['OBSCURE SHOP 42', aiCategory.id, 'ai'],
        ]);
      });

      it('asks Laya once per distinct merchant or name, however many rows share it', async () => {
        const { user, account } = await setup();
        const aiCategory = await make.category(user.id, { name: 'Misc' });
        layaEnabled = true;
        suggest.mockResolvedValue({ categoryId: aiCategory.id, categoryName: 'Misc' });

        await service.executeImport(
          user.id,
          [
            row({ name: 'ODD SHOP', date: '2026-01-15' }),
            row({ name: 'odd shop', date: '2026-01-16' }),
            row({ name: 'ODD SHOP', date: '2026-01-17' }),
          ],
          account.id,
          keepDuplicates,
          'a.csv',
          'csv',
        );

        expect(suggest).toHaveBeenCalledTimes(1);
        expect((await txnsOf(account.id)).map((r) => r.categoryId)).toEqual([
          aiCategory.id,
          aiCategory.id,
          aiCategory.id,
        ]);
      });

      it('runs the rule engine once per distinct row text', async () => {
        const { user, account } = await setup();
        const categorize = vi.spyOn(auto, 'categorize');

        await service.executeImport(
          user.id,
          [
            row({ date: '2026-01-15' }),
            row({ date: '2026-01-16' }),
            row({ date: '2026-01-17', name: 'Other' }),
          ],
          account.id,
          keepDuplicates,
          'a.csv',
          'csv',
        );

        expect(categorize).toHaveBeenCalledTimes(2);
        categorize.mockRestore();
      });

      it('still imports the row when the rule engine fails', async () => {
        const { user, account } = await setup();
        const failing = new ImportService(
          t.db,
          undefined,
          fromPartial<AutoCategorizationService>({
            categorize: vi.fn().mockRejectedValue(new Error('engine down')),
          }),
        );

        const result = await failing.executeImport(
          user.id,
          [row()],
          account.id,
          keepDuplicates,
          'a.csv',
          'csv',
        );

        expect(result).toMatchObject({ importedCount: 1, skippedCount: 0 });
        expect((await txnsOf(account.id))[0]!.categoryId).toBeNull();
      });
    });
  });

  describe('getImportHistory', () => {
    it("lists the user's imports with the account name, and nobody else's", async () => {
      const { user, account } = await setup();
      const stranger = await make.user();
      const strangerAccount = await make.account(stranger.id);
      await service.executeImport(user.id, [row()], account.id, keepDuplicates, 'mine.csv', 'csv');
      await service.executeImport(
        stranger.id,
        [row()],
        strangerAccount.id,
        keepDuplicates,
        'theirs.csv',
        'csv',
      );

      const history = await service.getImportHistory(user.id);

      expect(history).toHaveLength(1);
      expect(history[0]).toMatchObject({
        fileName: 'mine.csv',
        fileType: 'csv',
        accountId: account.id,
        accountName: account.name,
        totalRows: 1,
        importedCount: 1,
      });
    });

    it('is empty for a user who never imported', async () => {
      const { user } = await setup();
      expect(await service.getImportHistory(user.id)).toEqual([]);
    });
  });
});
