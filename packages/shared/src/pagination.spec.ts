import { describe, it, expect } from 'vitest';
import { paginate } from './pagination';

describe('paginate', () => {
  it('wraps rows in the nested meta envelope the API returns', () => {
    expect(paginate(['a', 'b'], 5, 2, 2)).toEqual({
      data: ['a', 'b'],
      meta: { page: 2, limit: 2, total: 5, totalPages: 3 },
    });
  });

  it('rounds a partial last page up', () => {
    expect(paginate([], 101, 1, 50).meta.totalPages).toBe(3);
  });

  it('reports no pages when there is nothing to page over', () => {
    expect(paginate([], 0, 1, 50).meta.totalPages).toBe(0);
  });

  it('does not divide by a zero limit', () => {
    expect(paginate([], 10, 1, 0).meta.totalPages).toBe(0);
  });
});
