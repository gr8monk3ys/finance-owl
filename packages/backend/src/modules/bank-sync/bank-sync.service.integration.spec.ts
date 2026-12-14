import { fromPartial } from '@total-typescript/shoehorn';
import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CryptoService } from '../../common/crypto/crypto.service';
import * as schema from '../../database/schema';
import { createTestDatabase, fixtures, type TestDatabase } from '../../testing/test-database';
import type { AggregatorFactory } from './aggregator.factory';
import type {
  AggregatorAccount,
  BankAggregatorProvider,
  ExchangeResult,
} from './aggregator.interface';
import { BankSyncService } from './bank-sync.service';
import type { PlaidProvider } from './plaid.provider';

const ACCESS_TOKEN = 'access-sandbox-token';
const MISSING = '00000000-0000-0000-0000-000000000000';

const bankAccount = (overrides: Partial<AggregatorAccount> = {}): AggregatorAccount => ({
  externalId: 'plaid-acct-1',
  name: 'Checking',
  officialName: 'Premium Checking',
  type: 'checking',
  subtype: 'checking',
  mask: '1234',
  currentBalance: 5000,
  availableBalance: 4800,
  creditLimit: null,
  currency: 'USD',
  ...overrides,
});

describe('BankSyncService against Postgres', () => {
  let t: TestDatabase;
  let make: ReturnType<typeof fixtures>;
  let crypto: CryptoService;
  let service: BankSyncService;

  // The aggregators (Plaid, MX, ...) are external: faked at their own boundary.
  const provider = {
    name: 'plaid',
    createLinkToken: vi.fn<BankAggregatorProvider['createLinkToken']>(),
    exchangeToken: vi.fn<BankAggregatorProvider['exchangeToken']>(),
    getAccounts: vi.fn<BankAggregatorProvider['getAccounts']>(),
    removeConnection: vi.fn<BankAggregatorProvider['removeConnection']>(),
  };
  const mx = { name: 'mx', createLinkToken: vi.fn<BankAggregatorProvider['createLinkToken']>() };
  const createUpdateLinkToken = vi.fn<PlaidProvider['createUpdateLinkToken']>();
  let defaultName = 'plaid';
  let available: { name: string; exchangeToken?: BankAggregatorProvider['exchangeToken'] }[] = [
    provider,
    mx,
  ];
  const factory = {
    getDefaultProvider: () => provider,
    getProvider: (name: string) => {
      const found = available.find((p) => p.name === name);
      if (!found) throw new NotFoundException(`Aggregator "${name}" is not available.`);
      return found;
    },
    getDefaultProviderName: () => defaultName,
    getAvailableProviders: () => available,
  };

  beforeAll(async () => {
    t = await createTestDatabase();
    make = fixtures(t.db);
    crypto = new CryptoService(new ConfigService({ ENCRYPTION_KEY: 'ab'.repeat(32) }));
    crypto.onModuleInit();
    service = new BankSyncService(
      t.db,
      fromPartial<AggregatorFactory>(factory),
      fromPartial<PlaidProvider>({ createUpdateLinkToken }),
      crypto,
    );
  });
  afterAll(() => t.close());

  beforeEach(() => {
    vi.resetAllMocks();
    defaultName = 'plaid';
    available = [provider, mx];
  });

  async function linkedItem(userId: string) {
    const [item] = await t.db
      .insert(schema.plaidItems)
      .values({
        userId,
        plaidItemId: `plaid-item-${userId}`,
        accessToken: crypto.encrypt(ACCESS_TOKEN),
        institutionId: 'ins_1',
        institutionName: 'Test Bank',
      })
      .returning();
    return item!;
  }
  const accountsOf = (userId: string) =>
    t.db.select().from(schema.accounts).where(eq(schema.accounts.userId, userId));

  describe('createLinkToken', () => {
    it('asks the default aggregator when none is named', async () => {
      const token = {
        linkToken: 'link-1',
        expiration: '2026-03-15T12:00:00Z',
        provider: 'plaid' as const,
      };
      provider.createLinkToken.mockResolvedValue(token);

      expect(await service.createLinkToken('user-1')).toEqual(token);
      expect(provider.createLinkToken).toHaveBeenCalledWith('user-1');
    });

    it('asks the named aggregator', async () => {
      const token = {
        linkToken: 'link-2',
        expiration: '2026-03-15T12:00:00Z',
        provider: 'mx' as const,
      };
      mx.createLinkToken.mockResolvedValue(token);

      expect(await service.createLinkToken('user-1', 'mx')).toEqual(token);
      expect(provider.createLinkToken).not.toHaveBeenCalled();
    });

    it('rejects an aggregator that is not available', async () => {
      await expect(service.createLinkToken('user-1', 'invalid')).rejects.toThrow(NotFoundException);
    });

    it('passes aggregator failures through', async () => {
      provider.createLinkToken.mockRejectedValue(new Error('Plaid API failure'));
      await expect(service.createLinkToken('user-1')).rejects.toThrow('Plaid API failure');
    });
  });

  describe('createUpdateLinkToken', () => {
    it('sends the decrypted access token of the item to Plaid', async () => {
      const user = await make.user();
      const item = await linkedItem(user.id);
      const token = { linkToken: 'link-update', expiration: '2026-03-15T12:00:00Z' };
      createUpdateLinkToken.mockResolvedValue(token);

      expect(await service.createUpdateLinkToken(user.id, item.id)).toEqual(token);
      expect(createUpdateLinkToken).toHaveBeenCalledWith(ACCESS_TOKEN);
    });

    it('throws NotFoundException for an unknown item or another user item, without calling Plaid', async () => {
      const owner = await make.user();
      const stranger = await make.user();
      const item = await linkedItem(owner.id);

      await expect(service.createUpdateLinkToken(owner.id, MISSING)).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.createUpdateLinkToken(stranger.id, item.id)).rejects.toThrow(
        NotFoundException,
      );
      expect(createUpdateLinkToken).not.toHaveBeenCalled();
    });
  });

  describe('exchangeAndStore', () => {
    const exchange = (overrides: Partial<ExchangeResult> = {}): ExchangeResult => ({
      accessToken: ACCESS_TOKEN,
      itemId: 'plaid-item-new',
      institutionId: 'ins_1',
      institutionName: 'Test Bank',
      provider: 'plaid',
      accounts: [
        bankAccount(),
        bankAccount({
          externalId: 'plaid-acct-2',
          name: 'Savings',
          officialName: 'High Yield Savings',
          type: 'savings',
          subtype: 'savings',
          mask: '5678',
          currentBalance: 25000,
          availableBalance: 25000,
        }),
      ],
      ...overrides,
    });

    it('stores the item with an encrypted token and one non-manual account per bank account', async () => {
      const user = await make.user();
      provider.exchangeToken.mockResolvedValue(exchange({ itemId: `item-${user.id}` }));

      const result = await service.exchangeAndStore(user.id, 'public-token');

      expect(provider.exchangeToken).toHaveBeenCalledWith('public-token');
      expect(result.provider).toBe('plaid');
      const [item] = await t.db
        .select()
        .from(schema.plaidItems)
        .where(eq(schema.plaidItems.userId, user.id));
      expect(item).toMatchObject({
        id: result.plaidItem.id,
        plaidItemId: `item-${user.id}`,
        institutionId: 'ins_1',
        institutionName: 'Test Bank',
      });
      expect(item!.accessToken).not.toContain(ACCESS_TOKEN);
      expect(crypto.decrypt(item!.accessToken)).toBe(ACCESS_TOKEN);

      const stored = await accountsOf(user.id);
      expect(result.accounts.map((a) => a.id).sort()).toEqual(stored.map((a) => a.id).sort());
      expect(
        stored.map((a) => [a.plaidAccountId, a.name, a.type, a.mask, a.isManual, a.plaidItemId]),
      ).toEqual(
        expect.arrayContaining([
          ['plaid-acct-1', 'Premium Checking', 'checking', '1234', false, item!.id],
          ['plaid-acct-2', 'High Yield Savings', 'savings', '5678', false, item!.id],
        ]),
      );
      expect(Number(stored.find((a) => a.plaidAccountId === 'plaid-acct-2')!.currentBalance)).toBe(
        25000,
      );
    });

    it('asks the named aggregator to exchange the token', async () => {
      const user = await make.user();
      const mxExchange = vi
        .fn()
        .mockResolvedValue(exchange({ itemId: `mx-${user.id}`, provider: 'mx' }));
      available = [provider, { name: 'mx', exchangeToken: mxExchange }];

      const result = await service.exchangeAndStore(user.id, 'public-token', 'mx');

      expect(mxExchange).toHaveBeenCalledWith('public-token');
      expect(provider.exchangeToken).not.toHaveBeenCalled();
      expect(result.provider).toBe('mx');
    });

    it('names the account after the bank name when there is no official name', async () => {
      const user = await make.user();
      provider.exchangeToken.mockResolvedValue(
        exchange({
          itemId: `item-${user.id}`,
          accounts: [bankAccount({ officialName: null, name: 'Plain Name' })],
        }),
      );

      await service.exchangeAndStore(user.id, 'public-token');

      expect((await accountsOf(user.id)).map((a) => a.name)).toEqual(['Plain Name']);
    });

    it('stores the item alone when the bank reports no accounts', async () => {
      const user = await make.user();
      provider.exchangeToken.mockResolvedValue(
        exchange({ itemId: `item-${user.id}`, accounts: [] }),
      );

      const result = await service.exchangeAndStore(user.id, 'public-token');

      expect(result.accounts).toEqual([]);
      expect(await service.getPlaidItems(user.id)).toHaveLength(1);
    });

    it('stores nothing when the exchange fails', async () => {
      const user = await make.user();
      provider.exchangeToken.mockRejectedValue(new Error('Invalid public token'));

      await expect(service.exchangeAndStore(user.id, 'bad')).rejects.toThrow(
        'Invalid public token',
      );

      expect(await service.getPlaidItems(user.id)).toEqual([]);
    });
  });

  describe('refreshBalances', () => {
    it("updates the balances of the user's matching accounts and returns how many the bank reported", async () => {
      const user = await make.user();
      const item = await linkedItem(user.id);
      const checking = await make.account(user.id, {
        plaidItemId: item.id,
        plaidAccountId: 'plaid-acct-1',
        currentBalance: 1,
      });
      const savings = await make.account(user.id, {
        plaidItemId: item.id,
        plaidAccountId: 'plaid-acct-2',
        currentBalance: 1,
      });
      provider.getAccounts.mockResolvedValue([
        bankAccount({ currentBalance: 5200, availableBalance: 5000 }),
        bankAccount({
          externalId: 'plaid-acct-2',
          currentBalance: 25100,
          availableBalance: 25100,
          creditLimit: 1000,
        }),
      ]);

      expect(await service.refreshBalances(user.id, item.id)).toBe(2);

      expect(provider.getAccounts).toHaveBeenCalledWith(ACCESS_TOKEN);
      const byId = new Map((await accountsOf(user.id)).map((a) => [a.id, a]));
      expect(Number(byId.get(checking.id)!.currentBalance)).toBe(5200);
      expect(Number(byId.get(checking.id)!.availableBalance)).toBe(5000);
      expect(Number(byId.get(savings.id)!.currentBalance)).toBe(25100);
      expect(Number(byId.get(savings.id)!.creditLimit)).toBe(1000);
    });

    it("never touches another user's account that has the same bank account id", async () => {
      const user = await make.user();
      const other = await make.user();
      const item = await linkedItem(user.id);
      const theirs = await make.account(other.id, {
        plaidAccountId: 'plaid-acct-1',
        currentBalance: 7,
      });
      provider.getAccounts.mockResolvedValue([bankAccount({ currentBalance: 9999 })]);

      await service.refreshBalances(user.id, item.id);

      expect(
        Number((await accountsOf(other.id)).find((a) => a.id === theirs.id)!.currentBalance),
      ).toBe(7);
    });

    it('returns 0 when the bank reports no accounts', async () => {
      const user = await make.user();
      const item = await linkedItem(user.id);
      provider.getAccounts.mockResolvedValue([]);
      expect(await service.refreshBalances(user.id, item.id)).toBe(0);
    });

    it('throws NotFoundException for an unknown item or another user item, without calling the bank', async () => {
      const owner = await make.user();
      const stranger = await make.user();
      const item = await linkedItem(owner.id);

      await expect(service.refreshBalances(owner.id, MISSING)).rejects.toThrow(NotFoundException);
      await expect(service.refreshBalances(stranger.id, item.id)).rejects.toThrow(
        NotFoundException,
      );
      expect(provider.getAccounts).not.toHaveBeenCalled();
    });

    it('leaves balances alone when the bank fails', async () => {
      const user = await make.user();
      const item = await linkedItem(user.id);
      const account = await make.account(user.id, {
        plaidItemId: item.id,
        plaidAccountId: 'plaid-acct-1',
        currentBalance: 3,
      });
      provider.getAccounts.mockRejectedValue(new Error('ITEM_LOGIN_REQUIRED'));

      await expect(service.refreshBalances(user.id, item.id)).rejects.toThrow(
        'ITEM_LOGIN_REQUIRED',
      );

      expect(
        Number((await accountsOf(user.id)).find((a) => a.id === account.id)!.currentBalance),
      ).toBe(3);
    });
  });

  describe('unlinkItem', () => {
    async function linkedWithData() {
      const user = await make.user();
      const item = await linkedItem(user.id);
      const account = await make.account(user.id, {
        plaidItemId: item.id,
        plaidAccountId: 'plaid-acct-1',
      });
      const manual = await make.account(user.id, { isManual: true });
      return { user, item, account, manual };
    }

    it('removes the connection at the bank, then deletes the item and its accounts', async () => {
      const { user, item, manual } = await linkedWithData();
      provider.removeConnection.mockResolvedValue(undefined);

      await service.unlinkItem(user.id, item.id);

      expect(provider.removeConnection).toHaveBeenCalledWith(ACCESS_TOKEN);
      expect(await service.getPlaidItems(user.id)).toEqual([]);
      expect((await accountsOf(user.id)).map((a) => a.id)).toEqual([manual.id]);
    });

    it('still deletes local records when the bank cannot be reached', async () => {
      const { user, item } = await linkedWithData();
      provider.removeConnection.mockRejectedValue(new Error('Provider unreachable'));

      await service.unlinkItem(user.id, item.id);

      expect(await service.getPlaidItems(user.id)).toEqual([]);
    });

    it('throws NotFoundException for another user item and deletes nothing', async () => {
      const { item, user } = await linkedWithData();
      const stranger = await make.user();

      await expect(service.unlinkItem(stranger.id, item.id)).rejects.toThrow(NotFoundException);
      await expect(service.unlinkItem(user.id, MISSING)).rejects.toThrow(NotFoundException);

      expect(provider.removeConnection).not.toHaveBeenCalled();
      expect(await service.getPlaidItems(user.id)).toHaveLength(1);
      expect(await accountsOf(user.id)).toHaveLength(2);
    });

    it('also removes the transactions of the unlinked accounts', async () => {
      const { user, item, account } = await linkedWithData();
      await make.transaction(user.id, account.id);

      await service.unlinkItem(user.id, item.id);

      expect(
        await t.db
          .select()
          .from(schema.transactions)
          .where(eq(schema.transactions.userId, user.id)),
      ).toEqual([]);
    });
  });

  describe('getPlaidItems', () => {
    it('lists only the caller items, without the access token or cursor', async () => {
      const user = await make.user();
      const other = await make.user();
      const mine = await linkedItem(user.id);
      await linkedItem(other.id);

      const items = await service.getPlaidItems(user.id);

      expect(items).toHaveLength(1);
      expect(items[0]).toEqual({
        id: mine.id,
        institutionName: 'Test Bank',
        institutionId: 'ins_1',
        status: 'active',
        errorCode: null,
        createdAt: mine.createdAt,
      });
    });

    it('is empty for a user without items', async () => {
      const user = await make.user();
      expect(await service.getPlaidItems(user.id)).toEqual([]);
    });
  });

  describe('updateItemStatus', () => {
    it('records the status and error code of the item with that Plaid item id', async () => {
      const user = await make.user();
      const item = await linkedItem(user.id);

      await service.updateItemStatus(item.plaidItemId, 'error', 'ITEM_LOGIN_REQUIRED');

      expect((await service.getPlaidItems(user.id))[0]).toMatchObject({
        status: 'error',
        errorCode: 'ITEM_LOGIN_REQUIRED',
      });
    });

    it('clears the error code when none is given', async () => {
      const user = await make.user();
      const item = await linkedItem(user.id);
      await service.updateItemStatus(item.plaidItemId, 'error', 'ITEM_LOGIN_REQUIRED');

      await service.updateItemStatus(item.plaidItemId, 'active');

      expect((await service.getPlaidItems(user.id))[0]).toMatchObject({
        status: 'active',
        errorCode: null,
      });
    });
  });

  describe('getPlaidItemRaw and getDecryptedAccessToken', () => {
    it('returns the full row for the owner, whose token decrypts to the original', async () => {
      const user = await make.user();
      const item = await linkedItem(user.id);

      const raw = await service.getPlaidItemRaw(user.id, item.id);

      expect(raw.id).toBe(item.id);
      expect(service.getDecryptedAccessToken(raw.accessToken)).toBe(ACCESS_TOKEN);
    });

    it('throws NotFoundException for an unknown item or another user', async () => {
      const owner = await make.user();
      const stranger = await make.user();
      const item = await linkedItem(owner.id);

      await expect(service.getPlaidItemRaw(owner.id, MISSING)).rejects.toThrow(NotFoundException);
      await expect(service.getPlaidItemRaw(stranger.id, item.id)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('getAvailableProviders', () => {
    it('flags the default aggregator', () => {
      defaultName = 'mx';
      expect(service.getAvailableProviders()).toEqual([
        { name: 'plaid', isDefault: false },
        { name: 'mx', isDefault: true },
      ]);
    });

    it('is empty when no aggregator is configured', () => {
      available = [];
      expect(service.getAvailableProviders()).toEqual([]);
    });
  });
});
