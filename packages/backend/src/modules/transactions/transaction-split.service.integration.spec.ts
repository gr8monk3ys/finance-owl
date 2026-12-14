import { BadRequestException, NotFoundException } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '../../database/schema';
import { createTestDatabase, fixtures, type TestDatabase } from '../../testing/test-database';
import { TransactionSplitService } from './transaction-split.service';

describe('TransactionSplitService against Postgres', () => {
  let t: TestDatabase;
  let service: TransactionSplitService;
  let make: ReturnType<typeof fixtures>;

  beforeAll(async () => {
    t = await createTestDatabase();
    make = fixtures(t.db);
    service = new TransactionSplitService(t.db);
  });
  afterAll(() => t.close());

  async function setup(amount = 100) {
    const user = await make.user();
    const account = await make.account(user.id);
    const transaction = await make.transaction(user.id, account.id, { amount });
    const groceries = await make.category(user.id, {
      name: 'Groceries',
      color: '#0f0',
      icon: 'cart',
    });
    const household = await make.category(user.id, { name: 'Household' });
    return { user, account, transaction, groceries, household };
  }

  const storedSplits = (transactionId: string) =>
    t.db
      .select()
      .from(schema.transactionSplits)
      .where(eq(schema.transactionSplits.transactionId, transactionId));

  describe('splitTransaction', () => {
    it('stores the splits and returns them with their category details', async () => {
      const { user, transaction, groceries, household } = await setup();

      const result = await service.splitTransaction(user.id, transaction.id, [
        { categoryId: groceries.id, amount: 60, note: 'food' },
        { categoryId: household.id, amount: 40 },
      ]);

      expect(result).toHaveLength(2);
      expect(result).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            transactionId: transaction.id,
            categoryId: groceries.id,
            amount: 60,
            note: 'food',
            categoryName: 'Groceries',
            categoryColor: '#0f0',
            categoryIcon: 'cart',
          }),
          expect.objectContaining({ categoryId: household.id, amount: 40, note: null }),
        ]),
      );
      expect(await storedSplits(transaction.id)).toHaveLength(2);
    });

    it('accepts splits without a category, note or household member', async () => {
      const { user, transaction } = await setup();

      const result = await service.splitTransaction(user.id, transaction.id, [
        { amount: 60 },
        { amount: 40 },
      ]);

      expect(result).toEqual([
        expect.objectContaining({
          categoryId: null,
          note: null,
          householdMemberId: null,
          categoryName: null,
        }),
        expect.objectContaining({ categoryId: null }),
      ]);
    });

    it('splits a negative transaction with negative parts', async () => {
      const { user, transaction } = await setup(-100);

      const result = await service.splitTransaction(user.id, transaction.id, [
        { amount: -60 },
        { amount: -40 },
      ]);

      expect(result.map((s) => s.amount).sort()).toEqual([-60, -40].sort());
    });

    it('accepts many splits that sum to the transaction', async () => {
      const { user, transaction } = await setup();

      await service.splitTransaction(
        user.id,
        transaction.id,
        [25, 25, 25, 25].map((amount) => ({ amount })),
      );

      expect(await storedSplits(transaction.id)).toHaveLength(4);
    });

    it('replaces the splits it had before', async () => {
      const { user, transaction } = await setup();
      await service.splitTransaction(user.id, transaction.id, [{ amount: 70 }, { amount: 30 }]);

      await service.splitTransaction(user.id, transaction.id, [{ amount: 10 }, { amount: 90 }]);

      const amounts = (await storedSplits(transaction.id)).map((s) => s.amount).sort();
      expect(amounts).toEqual(['10.0000', '90.0000']);
    });

    it('stores household members of a household the user belongs to', async () => {
      const { user, transaction } = await setup();
      const [household] = await t.db
        .insert(schema.households)
        .values({ name: 'Home', ownerId: user.id })
        .returning();
      const partner = await make.user();
      const members = await t.db
        .insert(schema.householdMembers)
        .values([
          { householdId: household!.id, userId: user.id, role: 'owner' },
          { householdId: household!.id, userId: partner.id, role: 'editor' },
        ])
        .returning();

      const result = await service.splitTransaction(user.id, transaction.id, [
        { amount: 50, householdMemberId: members[0]!.id },
        { amount: 50, householdMemberId: members[1]!.id },
      ]);

      expect(result.map((s) => s.householdMemberId).sort()).toEqual(
        members.map((m) => m.id).sort(),
      );
    });

    it('rejects a household member from a household the user is not in, and stores nothing', async () => {
      const { user, transaction } = await setup();
      const stranger = await make.user();
      const [elsewhere] = await t.db
        .insert(schema.households)
        .values({ name: 'Elsewhere', ownerId: stranger.id })
        .returning();
      const [foreignMember] = await t.db
        .insert(schema.householdMembers)
        .values({ householdId: elsewhere!.id, userId: stranger.id, role: 'owner' })
        .returning();

      await expect(
        service.splitTransaction(user.id, transaction.id, [
          { amount: 50, householdMemberId: foreignMember!.id },
          { amount: 50 },
        ]),
      ).rejects.toThrow(new BadRequestException('Household member not found'));
      expect(await storedSplits(transaction.id)).toEqual([]);
    });

    it('accepts a system category and rejects another user’s category', async () => {
      const { user, transaction } = await setup();
      const system = await make.category(null, { name: 'System Groceries' });
      const other = await make.user();
      const theirs = await make.category(other.id);

      await expect(
        service.splitTransaction(user.id, transaction.id, [
          { categoryId: system.id, amount: 50 },
          { amount: 50 },
        ]),
      ).resolves.toHaveLength(2);

      await expect(
        service.splitTransaction(user.id, transaction.id, [
          { categoryId: theirs.id, amount: 50 },
          { amount: 50 },
        ]),
      ).rejects.toThrow(new BadRequestException('Category not found'));
    });

    it('keeps the earlier splits when a replacement is rejected', async () => {
      const { user, transaction } = await setup();
      await service.splitTransaction(user.id, transaction.id, [{ amount: 70 }, { amount: 30 }]);

      await expect(
        service.splitTransaction(user.id, transaction.id, [{ amount: 10 }, { amount: 10 }]),
      ).rejects.toThrow(BadRequestException);

      expect((await storedSplits(transaction.id)).map((s) => s.amount).sort()).toEqual([
        '30.0000',
        '70.0000',
      ]);
    });

    it('throws NotFound for a missing transaction or another user’s', async () => {
      const { user, transaction } = await setup();
      const other = await make.user();

      await expect(
        service.splitTransaction(user.id, 'non-existent', [{ amount: 50 }, { amount: 50 }]),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.splitTransaction(other.id, transaction.id, [{ amount: 50 }, { amount: 50 }]),
      ).rejects.toThrow(NotFoundException);
    });

    describe('validation', () => {
      it.each([[[]], [[{ amount: 100 }]]])('requires at least 2 splits (%j)', async (splits) => {
        const { user, transaction } = await setup();

        await expect(service.splitTransaction(user.id, transaction.id, splits)).rejects.toThrow(
          new BadRequestException('At least 2 splits are required'),
        );
      });

      it('rejects splits that do not sum to the transaction and says by how much', async () => {
        const { user, transaction } = await setup();

        await expect(
          service.splitTransaction(user.id, transaction.id, [
            { amount: 33 },
            { amount: 33 },
            { amount: 33 },
          ]),
        ).rejects.toThrow(
          new BadRequestException(
            'Split amounts must sum to the transaction amount. Expected 100.00, got 99.00',
          ),
        );
      });

      it('rejects a zero-amount split', async () => {
        const { user, transaction } = await setup();

        await expect(
          service.splitTransaction(user.id, transaction.id, [{ amount: 100 }, { amount: 0 }]),
        ).rejects.toThrow(new BadRequestException('Split amount cannot be zero'));
      });

      it('rejects a one-cent difference instead of tolerating it', async () => {
        const { user, transaction } = await setup();

        await expect(
          service.splitTransaction(user.id, transaction.id, [{ amount: 50.01 }, { amount: 50 }]),
        ).rejects.toThrow(BadRequestException);
      });

      it('rejects amounts with fractions of a cent', async () => {
        const { user, transaction } = await setup();

        await expect(
          service.splitTransaction(user.id, transaction.id, [
            { amount: 50.005 },
            { amount: 49.995 },
          ]),
        ).rejects.toThrow(new BadRequestException('Split amounts cannot have fractions of a cent'));
      });

      it('sums cents exactly where floating point would drift', async () => {
        const { user, transaction } = await setup(0.3);

        const result = await service.splitTransaction(user.id, transaction.id, [
          { amount: 0.1 },
          { amount: 0.2 },
        ]);

        expect(result.map((s) => s.amount).sort()).toEqual([0.1, 0.2]);
      });
    });

    it('splits any amount into parts that sum to it exactly (seeded random)', async () => {
      let state = 20261213;
      const random = () => {
        state = (state * 1664525 + 1013904223) % 2 ** 32;
        return state / 2 ** 32;
      };

      for (let run = 0; run < 25; run++) {
        const totalCents = 2 + Math.floor(random() * 99_999_999);
        const parts = 2 + Math.floor(random() * 6);
        const cuts = [
          ...new Set(
            Array.from({ length: parts - 1 }, () => 1 + Math.floor(random() * (totalCents - 1))),
          ),
        ].sort((a, b) => a - b);
        const bounds = [0, ...cuts, totalCents];
        const partCents = bounds.slice(1).map((b, i) => b - bounds[i]!);
        if (partCents.length < 2) continue;

        const { user, transaction } = await setup(totalCents / 100);
        await service.splitTransaction(
          user.id,
          transaction.id,
          partCents.map((c) => ({ amount: c / 100 })),
        );

        const [sum] = await t.db
          .select({ sum: sql<string>`sum(${schema.transactionSplits.amount})` })
          .from(schema.transactionSplits)
          .where(eq(schema.transactionSplits.transactionId, transaction.id));
        const [parent] = await t.db
          .select({ amount: schema.transactions.amount })
          .from(schema.transactions)
          .where(eq(schema.transactions.id, transaction.id));
        expect(sum!.sum, `run ${run}, parts ${partCents.join(',')}`).toBe(String(parent!.amount));
      }
    });
  });

  describe('getSplits', () => {
    it('returns the splits with category information', async () => {
      const { user, transaction, groceries } = await setup();
      await service.splitTransaction(user.id, transaction.id, [
        { categoryId: groceries.id, amount: 60 },
        { amount: 40 },
      ]);

      const result = await service.getSplits(user.id, transaction.id);

      expect(result.map((s) => [s.categoryName, s.amount]).sort()).toEqual(
        [
          ['Groceries', 60],
          [null, 40],
        ].sort(),
      );
    });

    it('returns an empty list for a transaction without splits', async () => {
      const { user, transaction } = await setup();
      expect(await service.getSplits(user.id, transaction.id)).toEqual([]);
    });

    it('throws NotFound for another user’s or an unknown transaction', async () => {
      const { transaction } = await setup();
      const other = await make.user();

      await expect(service.getSplits(other.id, transaction.id)).rejects.toThrow(NotFoundException);
      await expect(service.getSplits(other.id, 'non-existent')).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateSplits', () => {
    it('replaces all splits', async () => {
      const { user, transaction } = await setup();
      await service.splitTransaction(user.id, transaction.id, [{ amount: 70 }, { amount: 30 }]);

      const result = await service.updateSplits(user.id, transaction.id, [
        { amount: 20 },
        { amount: 30 },
        { amount: 50 },
      ]);

      expect(result.map((s) => s.amount).sort((a, b) => a - b)).toEqual([20, 30, 50]);
      expect(await storedSplits(transaction.id)).toHaveLength(3);
    });

    it('validates the new amounts and throws NotFound for an unknown transaction', async () => {
      const { user, transaction } = await setup();

      await expect(
        service.updateSplits(user.id, transaction.id, [{ amount: 10 }, { amount: 10 }]),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.updateSplits(user.id, 'non-existent', [{ amount: 50 }, { amount: 50 }]),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('removeSplits', () => {
    it('deletes all splits of the transaction and nobody else’s', async () => {
      const mine = await setup();
      const another = await setup();
      await service.splitTransaction(mine.user.id, mine.transaction.id, [
        { amount: 60 },
        { amount: 40 },
      ]);
      await service.splitTransaction(another.user.id, another.transaction.id, [
        { amount: 60 },
        { amount: 40 },
      ]);

      await expect(
        service.removeSplits(mine.user.id, mine.transaction.id),
      ).resolves.toBeUndefined();

      expect(await storedSplits(mine.transaction.id)).toEqual([]);
      expect(await storedSplits(another.transaction.id)).toHaveLength(2);
    });

    it('succeeds when there is nothing to remove', async () => {
      const { user, transaction } = await setup();
      await expect(service.removeSplits(user.id, transaction.id)).resolves.toBeUndefined();
    });

    it('throws NotFound for another user’s transaction and keeps its splits', async () => {
      const { user, transaction } = await setup();
      const other = await make.user();
      await service.splitTransaction(user.id, transaction.id, [{ amount: 60 }, { amount: 40 }]);

      await expect(service.removeSplits(other.id, transaction.id)).rejects.toThrow(
        NotFoundException,
      );
      expect(await storedSplits(transaction.id)).toHaveLength(2);
    });
  });
});
