import { describe, it, expect } from 'vitest';
import { Plaid } from 'plaid';
import { toPlaidEnum } from './plaid.provider';

describe('toPlaidEnum', () => {
  it('returns the matching Plaid enum member', () => {
    expect(toPlaidEnum(Plaid.Products, 'transactions')).toBe(Plaid.Products.Transactions);
    expect(toPlaidEnum(Plaid.CountryCode, 'US')).toBe(Plaid.CountryCode.Us);
  });

  it('rejects a value that is not a member', () => {
    expect(() => toPlaidEnum(Plaid.Products, 'not-a-product')).toThrow(
      'Unsupported Plaid value: not-a-product',
    );
  });
});
