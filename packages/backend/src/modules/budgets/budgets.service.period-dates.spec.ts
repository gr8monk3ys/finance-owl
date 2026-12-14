import { fromAny } from '@total-typescript/shoehorn';
import { describe, it, expect } from 'vitest';
import { BudgetsService } from './budgets.service';

/**
 * Previous-period date math is pure, so it is tested without a database.
 *
 * The period helpers format local-midnight Dates with toISOString(), so their
 * exact date strings only hold in UTC (which is what CI runs in). East of UTC
 * every boundary shifts back a day; those assertions are skipped there rather
 * than encoding the shift.
 */
const isUtc = new Date().getTimezoneOffset() === 0;

describe('BudgetsService', () => {
  const service = new BudgetsService(fromAny({}), fromAny({}));

  describe('getPreviousPeriodDates', () => {
    it('returns the whole previous calendar year for annual budgets', () => {
      expect(service.getPreviousPeriodDates('annual', new Date(2026, 0, 1, 12))).toEqual({
        start: '2025-01-01',
        end: '2025-12-31',
      });
    });

    describe.skipIf(!isUtc)('date boundaries (UTC)', () => {
      it('weekly: returns the Monday–Sunday week before the current one', () => {
        // Wednesday 4 Nov 2026 -> current week starts Mon 2 Nov
        expect(service.getPreviousPeriodDates('weekly', new Date(2026, 10, 4, 12))).toEqual({
          start: '2026-10-26',
          end: '2026-11-01',
        });
      });

      it('weekly: treats Sunday as the last day of the week, not the first', () => {
        // Sunday 8 Nov 2026 still belongs to the week of Mon 2 Nov
        expect(service.getPreviousPeriodDates('weekly', new Date(2026, 10, 8, 12))).toEqual({
          start: '2026-10-26',
          end: '2026-11-01',
        });
      });

      it('biweekly: steps back one 14-day block from the 2024-01-01 epoch', () => {
        // 20 Jan 2024 is in block #1 (15–28 Jan); the previous block is #0
        expect(service.getPreviousPeriodDates('biweekly', new Date(2024, 0, 20, 12))).toEqual({
          start: '2024-01-01',
          end: '2024-01-14',
        });
      });

      it('monthly: crosses the year boundary in January', () => {
        expect(service.getPreviousPeriodDates('monthly', new Date(2026, 0, 15, 12))).toEqual({
          start: '2025-12-01',
          end: '2025-12-31',
        });
      });

      it('monthly: ends February on the 29th in a leap year', () => {
        expect(service.getPreviousPeriodDates('monthly', new Date(2024, 2, 10, 12))).toEqual({
          start: '2024-02-01',
          end: '2024-02-29',
        });
      });

      it('quarterly: Q1 rolls back to Q4 of the previous year', () => {
        expect(service.getPreviousPeriodDates('quarterly', new Date(2026, 1, 10, 12))).toEqual({
          start: '2025-10-01',
          end: '2025-12-31',
        });
      });

      it('quarterly: Q3 rolls back to Q2 of the same year', () => {
        expect(service.getPreviousPeriodDates('quarterly', new Date(2026, 7, 1, 12))).toEqual({
          start: '2026-04-01',
          end: '2026-06-30',
        });
      });

      it('falls back to monthly for an unknown period', () => {
        const now = new Date(2026, 4, 20, 12);
        expect(service.getPreviousPeriodDates('fortnightly', now)).toEqual(
          service.getPreviousPeriodDates('monthly', now),
        );
        expect(service.getPreviousPeriodDates('fortnightly', now)).toEqual({
          start: '2026-04-01',
          end: '2026-04-30',
        });
      });
    });
  });
});
