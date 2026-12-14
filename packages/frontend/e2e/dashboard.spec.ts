import { test, expect } from './fixtures';

test.describe('Dashboard', () => {
  // Every test in this block uses the pre-authenticated page fixture
  test.beforeEach(async ({ authenticatedPage }) => {
    // Navigate explicitly to the dashboard in case login landed on /auth/setup
    await authenticatedPage.goto('/dashboard');
  });

  test('should load the dashboard page', async ({ authenticatedPage: page }) => {
    await expect(page).toHaveTitle(/Dashboard/);
    await expect(page.getByRole('heading', { level: 2, name: 'Dashboard' })).toBeVisible();
    await expect(page.getByText('Your financial overview at a glance')).toBeVisible();
  });

  test('should display the net worth summary card', async ({ authenticatedPage: page }) => {
    // Exact match to avoid also matching prose that mentions "net worth";
    // first() because the Net Worth widget can repeat the label.
    await expect(page.getByText('Net Worth', { exact: true }).first()).toBeVisible();
  });

  test('should display the budget remaining card', async ({ authenticatedPage: page }) => {
    await expect(page.getByText('Budget Remaining')).toBeVisible();
  });
});

test.describe('Dashboard — Sidebar navigation', () => {
  test.beforeEach(async ({ authenticatedPage }) => {
    await authenticatedPage.goto('/dashboard');
  });

  // Scope to the sidebar navigation — dashboard widgets can render links
  // with the same names (e.g. quick actions).
  const sidebar = (page: import('@playwright/test').Page) => page.getByRole('navigation');

  test('should navigate to Accounts via sidebar', async ({ authenticatedPage: page }) => {
    await sidebar(page).getByRole('link', { name: 'Accounts', exact: true }).click();
    await expect(page).toHaveURL(/\/accounts/);
    await expect(page.getByRole('heading', { level: 2, name: 'Accounts' })).toBeVisible();
  });

  test('should navigate to Transactions via sidebar', async ({ authenticatedPage: page }) => {
    await sidebar(page).getByRole('link', { name: 'Transactions', exact: true }).click();
    await expect(page).toHaveURL(/\/transactions/);
    await expect(page.getByRole('heading', { level: 2, name: 'Transactions' })).toBeVisible();
  });

  test('should navigate to Budgets via sidebar', async ({ authenticatedPage: page }) => {
    await sidebar(page).getByRole('link', { name: 'Budgets', exact: true }).click();
    await expect(page).toHaveURL(/\/budgets/);
    await expect(page.getByRole('heading', { level: 2, name: 'Budgets' })).toBeVisible();
  });

  test('should navigate to Savings Goals via sidebar', async ({ authenticatedPage: page }) => {
    await sidebar(page).getByRole('link', { name: 'Savings Goals', exact: true }).click();
    await expect(page).toHaveURL(/\/savings/);
  });

  test('should navigate to Subscriptions via sidebar', async ({ authenticatedPage: page }) => {
    await sidebar(page).getByRole('link', { name: 'Subscriptions', exact: true }).click();
    await expect(page).toHaveURL(/\/subscriptions/);
  });

  test('should not link to features whose backend was removed', async ({
    authenticatedPage: page,
  }) => {
    // See lib/config/features.ts (#197).
    for (const name of ['Reports', 'Investments', 'Credit Score', 'Envelopes', 'Forecast']) {
      await expect(sidebar(page).getByRole('link', { name, exact: true })).toHaveCount(0);
    }
  });

  test('should highlight the active nav item', async ({ authenticatedPage: page }) => {
    // On the dashboard page, the Dashboard link should have the active indicator
    const dashboardLink = sidebar(page).getByRole('link', { name: 'Dashboard', exact: true });
    await expect(dashboardLink).toHaveClass(/text-white/);
  });
});

test.describe('Dashboard — Removed and unavailable pages', () => {
  test('a removed page is the app 404', async ({ authenticatedPage: page }) => {
    await page.goto('/reports');
    await expect(page.getByRole('heading', { name: 'Page Not Found' })).toBeVisible();
  });

  for (const path of ['/credit', '/financial-health', '/bills/negotiate']) {
    test(`${path} says it is not available yet`, async ({ authenticatedPage: page }) => {
      await page.goto(path);
      await expect(page.getByRole('heading', { name: 'Not Available Yet' })).toBeVisible();
    });
  }
});
