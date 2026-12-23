// Q8 every page works with JavaScript off, and when the main script does not load.
import { test, expect } from '@playwright/test';
import { PAGES, expeditions } from '../lib/site.mjs';

async function usable(page, url) {
  await expect(page.locator('h1')).toBeVisible();
  // the menu links must be reachable: visible at once, or after pressing a visible menu button
  const link = page.locator('#peamenuu a').first();
  const toggle = page.locator('.menu-toggle');
  if (!(await link.isVisible()) && (await toggle.isVisible())) await toggle.click();
  await expect(link, `${url}: menu links`).toBeVisible();
  if (url === '/ekspeditsioonid/') await expect(page.locator('.exp-row:visible')).toHaveCount(expeditions.length);
  if (url === '/') {
    await expect(page.locator('.hero__title')).toBeVisible();
    await expect(page.locator('.hero__actions a').first()).toBeVisible();
    await expect(page.locator('.slide:visible')).toHaveCount(await page.locator('.slide').count());
  }
  if (url.startsWith('/ekspeditsioonid/') && url !== '/ekspeditsioonid/')
    await expect(page.locator('.carousel img').first()).toBeVisible();
}

test.describe('JavaScript off', () => {
  test.use({ javaScriptEnabled: false });
  for (const url of PAGES) {
    test(`Q8 usable without JavaScript: ${url}`, async ({ page }) => {
      await page.goto(url);
      await usable(page, url);
    });
  }

  test('Q8 without JavaScript the browser checks the forms', async ({ page }) => {
    const sent = [];
    page.on('request', (r) => r.method() === 'POST' && sent.push(r.url()));
    for (const [url, id] of [
      ['/kontakt/', '#kontaktivorm'],
      ['/registreerimine/', '#registreerimisvorm'],
      ['/registreerimine/', '#annetusvorm'],
    ]) {
      await page.goto(url);
      await page.locator(`${id} [type="submit"]`).click();
      await expect(page.locator(`${id} :invalid`).first()).toBeAttached();
    }
    expect(sent).toEqual([]);
  });
});

test.describe('main script blocked', () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/\/assets\/main-[^/]*\.js$/, (route) => route.abort());
  });
  for (const url of PAGES) {
    test(`Q8 usable when the script does not load: ${url}`, async ({ page }) => {
      await page.goto(url);
      await usable(page, url);
    });
  }
});
