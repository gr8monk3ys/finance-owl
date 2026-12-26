import { describe, expect, it } from 'vitest';
import { DEFAULT_WIDGETS, restoreLayout } from './dashboard-layout';

describe('restoreLayout', () => {
  it('starts from the default layout when nothing usable was saved', () => {
    for (const saved of [null, '', 'not json', '{"id":"net-worth"}', '[]', '[null, 3]']) {
      expect(restoreLayout(saved), String(saved)).toEqual(DEFAULT_WIDGETS);
    }
  });

  it('keeps the saved order and visibility', () => {
    const saved = [...DEFAULT_WIDGETS]
      .reverse()
      .map((w) => (w.type === 'net-worth' ? { ...w, visible: false } : w));

    expect(restoreLayout(JSON.stringify(saved))).toEqual(saved);
  });

  it('drops widgets that no longer exist and appends ones added since', () => {
    const saved = [
      { type: 'credit-score', visible: true },
      { type: 'savings-goals', visible: false },
    ];

    const layout = restoreLayout(JSON.stringify(saved));

    expect(layout[0]).toEqual({ type: 'savings-goals', visible: false });
    expect(layout).toHaveLength(DEFAULT_WIDGETS.length);
    expect(layout.map((w) => w.type)).not.toContain('credit-score');
  });
});
