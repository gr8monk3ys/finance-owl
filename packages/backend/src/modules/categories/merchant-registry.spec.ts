import { describe, expect, it } from 'vitest';
import { listCancellationEntries } from '../subscriptions/cancellation-catalog';
import { DEFAULT_CATEGORIES } from './default-categories';
import { SUBSCRIPTION_CATEGORY_TO_USER_CATEGORY, lookupMerchant } from './merchant-registry';
import { MERCHANT_DATABASE } from './merchant-database';

function treeHas(category: string, subcategory: string | null): boolean {
  const parent = DEFAULT_CATEGORIES.find((c) => c.name === category);
  if (!parent) return false;
  return subcategory === null || parent.children.some((c) => c.name === subcategory);
}

describe('lookupMerchant', () => {
  it('answers every question about one merchant from one call', () => {
    const match = lookupMerchant('NETFLIX.COM');
    expect(match.canonicalName).toBe('netflix');
    expect(match.subscriptionCategory).toBe('streaming');
    expect(match.userCategory).toEqual({
      category: 'Entertainment',
      subcategory: 'Streaming Services',
    });
    expect(match.cancellation?.name).toBe('Netflix');
  });

  it('resolves bank-feed spellings of one merchant to the same canonical name', () => {
    const names = ['NETFLIX.COM', 'Netflix Inc', 'netflix digital'].map(
      (raw) => lookupMerchant(raw).canonicalName,
    );
    expect(new Set(names)).toEqual(new Set(['netflix']));
  });

  it('files a subscription category with no spending entry through the explicit mapping', () => {
    const match = lookupMerchant('Backblaze');
    expect(match.subscriptionCategory).toBe('cloud_storage');
    expect(match.userCategory).toEqual(SUBSCRIPTION_CATEGORY_TO_USER_CATEGORY.cloud_storage);
  });

  it('knows nothing about an unknown merchant', () => {
    expect(lookupMerchant('Zzyzx Holdings')).toEqual({
      canonicalName: 'zzyzx holdings',
      subscriptionCategory: 'other',
      userCategory: null,
      cancellation: null,
    });
  });
});

describe('the two category vocabularies', () => {
  it('maps every subscription category to a node that exists in the user tree', () => {
    for (const target of Object.values(SUBSCRIPTION_CATEGORY_TO_USER_CATEGORY)) {
      if (target) expect(treeHas(target.category, target.subcategory)).toBe(true);
    }
  });

  it('keeps every merchant database entry inside the user tree', () => {
    for (const [key, entry] of Object.entries(MERCHANT_DATABASE)) {
      expect({ key, ok: treeHas(entry.category, entry.subcategory) }).toEqual({ key, ok: true });
    }
  });
});

describe('the cancellation catalog against the registry', () => {
  // Generic or category-less products: no subscription bucket fits them yet.
  const NO_CATEGORY_YET = new Set([
    'Bumble Premium',
    'Cable / Internet Provider',
    'Tinder Plus/Gold/Platinum',
    'Uber One',
    'Walmart+',
  ]);

  it.each(listCancellationEntries().map((e) => e.name))('%s resolves to its own entry', (name) => {
    if (name === 'Cable / Internet Provider') return;
    expect(lookupMerchant(name).cancellation?.name).toBe(name);
  });

  it.each(
    listCancellationEntries()
      .filter((e) => !NO_CATEGORY_YET.has(e.name))
      .map((e) => e.name),
  )('%s files under a user category', (name) => {
    expect(lookupMerchant(name).userCategory).not.toBeNull();
  });
});
