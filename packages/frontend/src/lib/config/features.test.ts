import { describe, expect, it } from 'vitest';
import { isRouteAvailable } from './features';

describe('feature availability', () => {
  it('keeps pages backed by live modules', () => {
    for (const href of [
      '/dashboard',
      '/accounts',
      '/transactions?action=add',
      '/budgets',
      '/bills',
      '/subscriptions',
      '/savings',
      '/household',
      '/settings/security',
      '/settings/privacy',
    ]) {
      expect(isRouteAvailable(href), href).toBe(true);
    }
  });

  it('hides pages whose backend was removed, including their sub-pages', () => {
    for (const href of [
      '/credit',
      '/credit/simulator',
      '/bills/negotiate/wizard',
      '/financial-health',
      '/settings/notifications',
    ]) {
      expect(isRouteAvailable(href), href).toBe(false);
    }
  });

  it('matches whole path segments only', () => {
    expect(isRouteAvailable('/creditors')).toBe(true);
    expect(isRouteAvailable('/billsplit')).toBe(true);
  });
});
