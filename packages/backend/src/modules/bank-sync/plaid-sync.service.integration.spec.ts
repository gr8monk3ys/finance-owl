import { fromPartial } from '@total-typescript/shoehorn';
import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CryptoService } from '../../common/crypto/crypto.service';
import * as schema from '../../database/schema';
import { createTestDatabase, fixtures, type TestDatabase } from '../../testing/test-database';
import type { AggregatorTransaction, TransactionSyncResult } from './aggregator.interface';
import type { PlaidProvider } from './plaid.provider';
import { PlaidSyncService } from './plaid-sync.service';

const ACCESS_TOKEN = 'access-sandbox-token';

const plaidTx = (overrides: Partial<AggregatorTransaction> = {}): AggregatorTransaction => ({
  externalId: 'plaid-tx-1',
  accountExternalId: 'plaid-acct-1',
  amount: 42.5,
  name: 'STARBUCKS',
  merchantName: 'Starbucks',
  description: 'STARBUCKS STORE 12345',
  date: '2026-02-10',
  authorizedDate: '2026-02-09',
  pending: false,
  category: 'Food and Drink, Coffee Shop',
  personalFinanceCategory: 'FOOD_AND_DRINK',
  ...overrides,
});

const page = (overrides: Partial<TransactionSyncResult> = {}): TransactionSyncResult => ({
  added: [],
  modified: [],
  removed: [],
  cursor: 'cursor-1',
  hasMore: false,
  ...overrides,
});

describe('PlaidSyncService against Postgres', () => {
  let t: TestDatabase;
  let make: ReturnType<typeof fixtures>;
  let crypto: CryptoService;
  let service: PlaidSyncService;
  // Plaid is external: it returns the queued pages in order and records what it was asked.
  let pages: TransactionSyncResult[] = [];
  const syncTransactions = vi.fn<PlaidProvider['syncTransactions']>(async () => {
    const next = pages.shift();
    if (!next) throw new Error('Plaid was asked for more pages than the test queued');
    return next;
  });

  beforeAll(async () => {
    t = await createTestDatabase();
    make = fixtures(t.db);
    crypto = new CryptoService(new ConfigService({ ENCRYPTION_KEY: 'ab'.repeat(32) }));
    crypto.onModuleInit();
    service = new PlaidSyncService(t.db, fromPartial<PlaidProvider>({ syncTransactions }), crypto);
  });
  afterAll(() => t.close());

  /** A user with a linked item holding one linked account `plaid-acct-1`. */
  async function setup(itemOverrides: Partial<typeof schema.plaidItems.$inferInsert> = {}) {
    syncTransactions.mockClear();
    pages = [];
    const user = await make.user();
    const [item] = await t.db
      .insert(schema.plaidItems)
      .values({
        userId: user.id,
        plaidItemId: `plaid-item-${user.id}`,
        accessToken: crypto.encrypt(ACCESS_TOKEN),
        ...itemOverrides,
      })
      .returning();
    const account = await make.account(user.id, {
      plaidItemId: item!.id,
      plaidAccountId: 'plaid-acct-1',
    });
    return { user, item: item!, account };
  }

  const txnsOf = (userId: string) =>
    t.db.select().from(schema.transactions).where(eq(schema.transactions.userId, userId));
  const itemOf = async (id: string) =>
    (await t.db.select().from(schema.plaidItems).where(eq(schema.plaidItems.id, id)))[0]!;

  /** Transaction ids are unique across the whole database, so each test gets its own. */
  let seq = 0;
  const txId = () => `plaid-tx-${++seq}`;

  it('stores added transactions on the linked account and saves the new cursor', async () => {
    const { user, item, account } = await setup();
    const id = txId();
    pages = [page({ added: [plaidTx({ externalId: id })], cursor: 'cursor-after' })];

    const stats = await service.syncTransactionsForItem(item.id, user.id);

    expect(stats).toEqual({ added: 1, modified: 0, removed: 0 });
    const [stored] = await txnsOf(user.id);
    expect(stored).toMatchObject({
      accountId: account.id,
      plaidTransactionId: id,
      name: 'STARBUCKS',
      merchantName: 'Starbucks',
      description: 'STARBUCKS STORE 12345',
      date: '2026-02-10',
      authorizedDate: '2026-02-09',
      pending: false,
      isManual: false,
      categorizationSource: 'plaid',
    });
    expect(Number(stored!.amount)).toBe(42.5);
    expect((await itemOf(item.id)).cursor).toBe('cursor-after');
  });

  it('leaves the categorization source empty when Plaid gave no category', async () => {
    const { user, item } = await setup();
    pages = [page({ added: [plaidTx({ externalId: txId(), personalFinanceCategory: null })] })];

    await service.syncTransactionsForItem(item.id, user.id);

    expect((await txnsOf(user.id))[0]!.categorizationSource).toBeNull();
  });

  it('updates a modified transaction in place', async () => {
    const { user, item, account } = await setup();
    const id = txId();
    await make.transaction(user.id, account.id, {
      plaidTransactionId: id,
      amount: 10,
      name: 'OLD',
      pending: true,
    });
    pages = [
      page({ modified: [plaidTx({ externalId: id, amount: 12.25, name: 'NEW', pending: false })] }),
    ];

    const stats = await service.syncTransactionsForItem(item.id, user.id);

    expect(stats).toEqual({ added: 0, modified: 1, removed: 0 });
    const rows = await txnsOf(user.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: 'NEW', pending: false });
    expect(Number(rows[0]!.amount)).toBe(12.25);
  });

  it('deletes removed transactions and keeps the others', async () => {
    const { user, item, account } = await setup();
    const gone = txId();
    const kept = txId();
    await make.transaction(user.id, account.id, { plaidTransactionId: gone });
    await make.transaction(user.id, account.id, { plaidTransactionId: kept });
    pages = [page({ removed: [gone] })];

    const stats = await service.syncTransactionsForItem(item.id, user.id);

    expect(stats).toEqual({ added: 0, modified: 0, removed: 1 });
    expect((await txnsOf(user.id)).map((r) => r.plaidTransactionId)).toEqual([kept]);
  });

  it('applies added, modified and removed from one page together', async () => {
    const { user, item, account } = await setup();
    const [modified, removed, added] = [txId(), txId(), txId()];
    await make.transaction(user.id, account.id, { plaidTransactionId: modified, name: 'BEFORE' });
    await make.transaction(user.id, account.id, { plaidTransactionId: removed });
    pages = [
      page({
        added: [plaidTx({ externalId: added })],
        modified: [plaidTx({ externalId: modified, name: 'AFTER' })],
        removed: [removed],
      }),
    ];

    const stats = await service.syncTransactionsForItem(item.id, user.id);

    expect(stats).toEqual({ added: 1, modified: 1, removed: 1 });
    const byId = new Map((await txnsOf(user.id)).map((r) => [r.plaidTransactionId, r.name]));
    expect(byId).toEqual(
      new Map([
        [modified, 'AFTER'],
        [added, 'STARBUCKS'],
      ]),
    );
  });

  it('follows every page, sends the stored cursor first, and saves the last cursor', async () => {
    const { user, item } = await setup({ cursor: 'stored-cursor' });
    const [a, b] = [txId(), txId()];
    pages = [
      page({ added: [plaidTx({ externalId: a })], cursor: 'cursor-1', hasMore: true }),
      page({ added: [plaidTx({ externalId: b })], cursor: 'cursor-2', hasMore: false }),
    ];

    const stats = await service.syncTransactionsForItem(item.id, user.id);

    expect(syncTransactions.mock.calls).toEqual([
      [ACCESS_TOKEN, 'stored-cursor'],
      [ACCESS_TOKEN, 'cursor-1'],
    ]);
    expect(stats.added).toBe(2);
    expect((await txnsOf(user.id)).map((r) => r.plaidTransactionId).sort()).toEqual([a, b].sort());
    expect((await itemOf(item.id)).cursor).toBe('cursor-2');
  });

  it('starts from no cursor on the first sync', async () => {
    const { user, item } = await setup();
    pages = [page()];

    await service.syncTransactionsForItem(item.id, user.id);

    expect(syncTransactions).toHaveBeenCalledExactlyOnceWith(ACCESS_TOKEN, null);
  });

  it('still saves the cursor for an empty page', async () => {
    const { user, item } = await setup();
    pages = [page({ cursor: 'only-cursor' })];

    expect(await service.syncTransactionsForItem(item.id, user.id)).toEqual({
      added: 0,
      modified: 0,
      removed: 0,
    });
    expect((await itemOf(item.id)).cursor).toBe('only-cursor');
  });

  it('skips added and modified transactions for accounts it does not know', async () => {
    const { user, item, account } = await setup();
    const known = txId();
    const stranger = txId();
    await make.transaction(user.id, account.id, { plaidTransactionId: known, name: 'KEEP' });
    pages = [
      page({
        added: [plaidTx({ externalId: stranger, accountExternalId: 'unknown-acct' })],
        modified: [
          plaidTx({ externalId: known, accountExternalId: 'unknown-acct', name: 'CHANGED' }),
        ],
      }),
    ];

    const stats = await service.syncTransactionsForItem(item.id, user.id);

    expect(stats).toEqual({ added: 0, modified: 0, removed: 0 });
    expect((await txnsOf(user.id)).map((r) => [r.plaidTransactionId, r.name])).toEqual([
      [known, 'KEEP'],
    ]);
  });

  it('does not duplicate a transaction Plaid reports as added twice', async () => {
    const { user, item } = await setup();
    const id = txId();
    pages = [
      page({
        added: [
          plaidTx({ externalId: id, name: 'FIRST' }),
          plaidTx({ externalId: id, name: 'SECOND' }),
        ],
      }),
    ];

    await service.syncTransactionsForItem(item.id, user.id);

    expect((await txnsOf(user.id)).map((r) => r.name)).toEqual(['SECOND']);
  });

  describe('categorization of an already stored transaction', () => {
    async function resync(source: string | null) {
      const { user, item, account } = await setup();
      const id = txId();
      const category = await make.category(user.id, { name: 'Coffee' });
      await make.transaction(user.id, account.id, {
        plaidTransactionId: id,
        categoryId: category.id,
        categorizationSource: source,
      });
      pages = [page({ modified: [plaidTx({ externalId: id })] })];
      await service.syncTransactionsForItem(item.id, user.id);
      return { stored: (await txnsOf(user.id))[0]!, category };
    }

    for (const source of ['user', 'rule']) {
      it(`keeps a ${source}-set category and its source`, async () => {
        const { stored, category } = await resync(source);
        expect(stored).toMatchObject({ categoryId: category.id, categorizationSource: source });
      });
    }

    it('marks the source as plaid when nobody set the category', async () => {
      const { stored } = await resync(null);
      expect(stored.categorizationSource).toBe('plaid');
    });
  });

  it('throws NotFoundException for an unknown item', async () => {
    const { user } = await setup();
    await expect(
      service.syncTransactionsForItem('00000000-0000-0000-0000-000000000000', user.id),
    ).rejects.toThrow(NotFoundException);
  });

  it("throws NotFoundException for another user's item and never calls Plaid", async () => {
    const { item } = await setup();
    const stranger = await make.user();

    await expect(service.syncTransactionsForItem(item.id, stranger.id)).rejects.toThrow(
      NotFoundException,
    );

    expect(syncTransactions).not.toHaveBeenCalled();
  });

  it('writes nothing and keeps the old cursor when Plaid fails on a later page', async () => {
    const { user, item } = await setup({ cursor: 'old' });
    pages = [page({ added: [plaidTx({ externalId: txId() })], cursor: 'c1', hasMore: true })];

    await expect(service.syncTransactionsForItem(item.id, user.id)).rejects.toThrow(
      'Plaid was asked for more pages',
    );

    expect(await txnsOf(user.id)).toEqual([]);
    expect((await itemOf(item.id)).cursor).toBe('old');
  });

  it('rolls back every page and the cursor when the database rejects a row', async () => {
    const { user, item } = await setup({ cursor: 'old' });
    const first = txId();
    pages = [
      page({ added: [plaidTx({ externalId: first })], cursor: 'c1', hasMore: true }),
      page({ added: [plaidTx({ externalId: txId(), amount: 1e20 })], cursor: 'c2' }),
    ];

    await expect(service.syncTransactionsForItem(item.id, user.id)).rejects.toThrow();

    expect(await txnsOf(user.id)).toEqual([]);
    expect((await itemOf(item.id)).cursor).toBe('old');
  });
});
