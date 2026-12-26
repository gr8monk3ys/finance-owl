export const WIDGET_META = {
  'net-worth': { label: 'Net Worth', description: 'Net worth, assets and liabilities' },
  'budget-progress': { label: 'Budget Progress', description: 'Progress bars for top budgets' },
  'recent-transactions': {
    label: 'Recent Transactions',
    description: 'Latest transactions list',
  },
  'account-balances': {
    label: 'Account Balances',
    description: 'All account balances at a glance',
  },
  'upcoming-bills': { label: 'Upcoming Bills', description: 'Next upcoming bill payments' },
  'savings-goals': {
    label: 'Savings Goals',
    description: 'Track progress toward savings goals',
  },
  'quick-actions': {
    label: 'Quick Actions',
    description: 'Shortcut buttons for common actions',
  },
} as const;

export type WidgetType = keyof typeof WIDGET_META;

export interface Widget {
  type: WidgetType;
  visible: boolean;
}

export const DEFAULT_WIDGETS: Widget[] = (Object.keys(WIDGET_META) as WidgetType[]).map((type) => ({
  type,
  visible: true,
}));

function parse(saved: string | null): unknown {
  try {
    return JSON.parse(saved ?? '');
  } catch {
    return null;
  }
}

/** The layout saved in this browser, brought up to date with the widgets that exist now. */
export function restoreLayout(saved: string | null): Widget[] {
  const parsed = parse(saved);
  const entries: Partial<Widget>[] = Array.isArray(parsed) ? parsed.filter(Boolean) : [];

  const kept = entries.flatMap(({ type, visible }) =>
    type && Object.hasOwn(WIDGET_META, type) ? [{ type, visible: visible !== false }] : [],
  );
  const missing = DEFAULT_WIDGETS.filter((w) => !kept.some((k) => k.type === w.type));
  return [...kept, ...missing];
}
