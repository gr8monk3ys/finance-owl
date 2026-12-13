import { test, expect } from '@playwright/test';
import { clickAndExpectVisible } from './helpers';

// The landing page header is sticky and holds the mobile menu in flow, so a
// jump that scrolls before the menu closes lands with the heading above the
// screen. Every menu item must leave its section heading visible below the
// header on a phone.
test.use({ viewport: { width: 390, height: 844 } });

const jumps = [
  { link: 'Features', heading: 'What it keeps watch over' },
  { link: 'How it works', heading: 'How it works' },
  { link: 'Pricing', heading: 'Pricing' },
];

for (const { link, heading } of jumps) {
  test(`mobile menu "${link}" shows its heading below the header`, async ({ page }) => {
    await page.goto('/');

    const menu = page.locator('#mobile-nav');
    await clickAndExpectVisible(page.getByRole('button', { name: 'Toggle menu' }), menu);
    await menu.getByRole('button', { name: link, exact: true }).click();
    await expect(menu).toBeHidden();

    const header = page.locator('header.masthead');
    const title = page.getByRole('heading', { level: 2, name: heading, exact: true });

    const headingInView = async () => {
      const headerBox = await header.boundingBox();
      const titleBox = await title.boundingBox();
      if (!headerBox || !titleBox) return false;
      const belowHeader = titleBox.y >= headerBox.y + headerBox.height;
      return belowHeader && titleBox.y + titleBox.height <= 844;
    };
    await expect.poll(headingInView, { timeout: 5_000 }).toBe(true);
  });
}
