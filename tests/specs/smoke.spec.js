// Q1 every page loads cleanly, Q2 no layout shift.
import { test, expect } from '@playwright/test';
import { PAGES, MISSING, watch, slowScroll, scrollWidths } from '../lib/site.mjs';

for (const url of PAGES) {
  test(`Q1 loads cleanly: ${url}`, async ({ page }) => {
    const missing = url === MISSING;
    const problems = watch(page, { allow404: missing });
    const response = await page.goto(url);
    expect(response.status()).toBe(missing ? 404 : 200);
    await expect(page.locator('h1')).toBeVisible();
    await slowScroll(page, { back: false });
    await page.waitForLoadState('networkidle');
    // pictures further along a sideways track load only when they are brought into view
    for (const img of await page.locator('img[loading="lazy"]').all()) {
      if (await img.evaluate((i) => i.complete || !i.getClientRects().length)) continue;
      await img.evaluate((i) => {
        i.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
        return new Promise((done) => {
          if (i.complete) done();
          i.onload = i.onerror = done;
          setTimeout(done, 5000);
        });
      });
    }
    const images = await page.evaluate(() =>
      [...document.images]
        .filter((i) => i.getClientRects().length)
        .filter((i) => !i.complete || i.naturalWidth === 0)
        .map((i) => i.currentSrc || i.src),
    );
    expect(images, 'broken images').toEqual([]);
    const w = await scrollWidths(page);
    expect(w.scroll, 'horizontal overflow').toBeLessThanOrEqual(w.client);
    expect(w.inner, 'layout viewport widened').toBeLessThanOrEqual(page.viewportSize().width);
    expect(problems).toEqual([]);
  });

  test(`Q2 no layout shift: ${url}`, async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'the layout-shift API exists in Chromium only');
    await page.addInitScript(() => {
      window.__cls = 0;
      window.__shifts = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          if (e.hadRecentInput) continue;
          window.__cls += e.value;
          window.__shifts.push({ v: e.value, at: Math.round(e.startTime), y: Math.round(scrollY) });
        }
      }).observe({ type: 'layout-shift', buffered: true });
    });
    await page.goto(url);
    await page.waitForTimeout(1500);
    await slowScroll(page, { back: false, pause: 200 });
    await page.waitForTimeout(500);
    const { cls, shifts } = await page.evaluate(() => ({ cls: window.__cls, shifts: window.__shifts }));
    test.info().annotations.push({ type: 'cls', description: cls.toFixed(4) });
    expect(cls, JSON.stringify(shifts)).toBeLessThanOrEqual(0.02);
  });
}
