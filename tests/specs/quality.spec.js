// Q13 axe: no serious or critical problem on any page, with the menu open and with form errors.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { PAGES } from '../lib/site.mjs';

async function serious(page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations
    .filter((v) => ['serious', 'critical'].includes(v.impact))
    .map(
      (v) =>
        `${v.id}: ${v.nodes
          .slice(0, 4)
          .map((n) => n.target.join(' '))
          .join(' | ')}`,
    );
}

for (const url of PAGES) {
  test(`Q13 axe: ${url}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(url);
    await page.evaluate(() => document.fonts.ready);
    expect(await serious(page)).toEqual([]);
  });
}

test('Q13 axe: form errors shown and menu open', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const url of ['/kontakt/', '/registreerimine/']) {
    await page.goto(url);
    for (const button of await page.locator('form[data-form] [type="submit"]').all()) await button.click();
    expect(await serious(page), url).toEqual([]);
  }
  if (page.viewportSize().width < 1024) {
    await page.locator('.menu-toggle').click();
    expect(await serious(page), 'menu open').toEqual([]);
  }
});
