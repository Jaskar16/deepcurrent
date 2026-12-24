// Every page works with JavaScript off, and when the main script does not load.
import { test, expect } from '@playwright/test';
import { TARGET } from '../lib/env.mjs';
import { PAGES, DETAIL_PATHS, LIST_ROWS } from '../lib/site.mjs';

async function usable(page, url) {
  await expect(page.locator('h1')).toBeVisible();
  if (url === '/admin/login') {
    // the admin's login has no site menu: the form itself has to be there
    await expect(page.locator('form button[type="submit"]')).toBeVisible();
    return;
  }
  // the menu links must be reachable: visible at once, or after pressing a visible menu button
  const link = page.locator('#peamenuu a').first();
  const toggle = page.locator('.menu-toggle');
  if (!(await link.isVisible()) && (await toggle.isVisible())) await toggle.click();
  await expect(link, `${url}: menu links`).toBeVisible();
  // the second page holds the two that are left, a search shows what it finds
  if (url === '/ekspeditsioonid/') await expect(page.locator('.exp-row:visible')).toHaveCount(LIST_ROWS);
  if (url === '/') {
    await expect(page.locator('.hero__title')).toBeVisible();
    await expect(page.locator('.hero__actions a').first()).toBeVisible();
    await expect(page.locator('.slide:visible')).toHaveCount(await page.locator('.slide').count());
  }
  if (DETAIL_PATHS.includes(url)) await expect(page.locator('.carousel img').first()).toBeVisible();
}

test.describe('JavaScript off', () => {
  test.use({ javaScriptEnabled: false });
  for (const url of PAGES) {
    test(`usable without JavaScript: ${url}`, async ({ page }) => {
      await page.goto(url);
      await usable(page, url);
    });
  }

  test('without JavaScript the browser checks the forms', async ({ page }) => {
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
  test('no dead controls when the script does not load', async ({ page }) => {
    await page.route(/\/assets\/main-[^/]*\.js$/, (route) => route.abort());
    for (const url of ['/', '/ekspeditsioonid/', PAGES[2], '/kontakt/', '/registreerimine/']) {
      await page.goto(url);
      await page.waitForLoadState('load');
      // on a phone the menu links are on the page, so the sound switch would show there too
      await expect.soft(page.locator('.sound-toggle'), `${url}: sound switch`).toBeHidden();
      await expect.soft(page.locator('[data-filters]:visible'), `${url}: filters`).toHaveCount(0);
      await expect
        .soft(
          page.locator('[data-slider-prev]:visible, [data-slider-next]:visible, [data-slider-dot]:visible'),
          `${url}: slider buttons`,
        )
        .toHaveCount(0);
      // every other button left on the page sends or clears a form, which works without the script
      await expect.soft(page.locator('button:visible:not([type="submit"]):not([type="reset"])'), url).toHaveCount(0);
    }
  });

  test.beforeEach(async ({ page }) => {
    await page.route(/\/assets\/main-[^/]*\.js$/, (route) => route.abort());
  });
  for (const url of PAGES) {
    test(`usable when the script does not load: ${url}`, async ({ page }) => {
      await page.goto(url);
      await usable(page, url);
    });
  }
});

test.describe('main script 5 s late', () => {
  // Guard for the fallback above: a script that is only slow must not switch the page to it.
  for (const url of ['/', '/ekspeditsioonid/', '/kontakt/']) {
    test(`no fallback and no extra shift when the script is late: ${url}`, async ({ page, browserName }) => {
      await page.addInitScript(() => {
        window.__flashed = false;
        window.__cls = 0;
        const look = () => {
          if (document.body && document.documentElement.classList.contains('no-js')) window.__flashed = true;
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
        if (PerformanceObserver.supportedEntryTypes.includes('layout-shift'))
          new PerformanceObserver((list) => {
            for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value;
          }).observe({ type: 'layout-shift', buffered: true });
      });
      const measure = async () => {
        await page.goto(url);
        await page.waitForLoadState('load');
        await page.waitForTimeout(1500);
        return page.evaluate(() => ({ flashed: window.__flashed, cls: window.__cls }));
      };
      const normal = await measure();
      let held = 0;
      await page.route(/\/assets\/main-[^/]*\.js$/, async (route) => {
        held++;
        await new Promise((done) => setTimeout(done, 5000));
        await route.continue();
      });
      const late = await measure();
      expect(held, 'the script was held back').toBe(1);
      expect(late.flashed, 'the no-JavaScript state showed').toBe(false);
      if (browserName === 'chromium') expect(late.cls).toBeLessThanOrEqual(normal.cls + 0.001);
    });
  }
});

// What leaves the browser when a valid form is sent and no script handles it. The test server answers a POST with the
// page itself; nothing goes anywhere else.
const radio = (page, name, value) => page.locator(`label:has(input[name="${name}"][value="${value}"])`).click();
const FORMS = [
  [
    '/kontakt/',
    '#kontaktivorm',
    async (page) => {
      await page.locator('#k-nimi').fill('Mari Maasikas');
      await page.locator('#k-email').fill('mari@example.com');
      await radio(page, 'teema', 'uldine');
      await page.locator('#k-sonum').fill('Tere, soovin lisainfot.');
      await page.locator('#k-nousolek').check();
    },
  ],
  [
    '/registreerimine/',
    '#registreerimisvorm',
    async (page) => {
      await page.locator('#r-ekspeditsioon').selectOption({ index: 1 });
      await page.locator('#r-nimi').fill('Mari Maasikas');
      await page.locator('#r-email').fill('mari@example.com');
      await radio(page, 'kogemus', 'algaja');
      await page.locator('#r-vanus').check();
      await page.locator('#r-nousolek').check();
    },
  ],
  [
    '/registreerimine/',
    '#annetusvorm',
    async (page) => {
      await radio(page, 'summa', '25');
      await radio(page, 'sagedus', 'uhekordne');
      await page.locator('#a-email').fill('mari@example.com');
      await page.locator('#a-nousolek').check();
    },
  ],
];

for (const mode of ['JavaScript off', 'script blocked']) {
  test.describe(`valid form, ${mode}`, () => {
    if (mode === 'JavaScript off') test.use({ javaScriptEnabled: false });
    test(`a valid form is sent to its own page: ${mode}`, async ({ page, baseURL }) => {
      test.skip(TARGET !== 'm3', 'module 3 only: module 4 forms are answered by its server (m4-forms.spec.js)');
      if (mode === 'script blocked') await page.route(/\/assets\/main-[^/]*\.js$/, (route) => route.abort());
      for (const [url, id, fill] of FORMS) {
        await page.goto(url);
        await fill(page);
        const sent = page.waitForRequest((r) => r.method() === 'POST');
        await page.locator(`${id} [type="submit"]`).click();
        const request = await sent;
        const response = await request.response();
        const fields = [...new URLSearchParams(request.postData()).keys()];
        const line = `${id}: POST ${new URL(request.url()).pathname} ${response.status()}, fields ${fields.join(' ')}`;
        test.info().annotations.push({ type: 'sent', description: line });
        console.log(`[${test.info().project.name}] ${mode} ${line}`);
        expect(request.url()).toBe(new URL(url, baseURL).href);
        expect(fields).toContain('email');
        await expect(page.locator('[data-form-success]:visible'), 'no success message').toHaveCount(0);
      }
    });
  });
}
