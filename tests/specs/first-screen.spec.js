// Q3 first screen on phones with Safari's toolbars showing; the header never covers text on Home.
import { test, expect } from '@playwright/test';
import { frames } from '../lib/site.mjs';

test('Q3 headline, both buttons and the pause button are in the first screen', async ({ page }) => {
  await page.goto('/');
  const height = page.viewportSize().height;
  const parts = {
    headline: page.locator('.hero__title'),
    expeditions: page.locator('.hero__actions a').nth(0),
    support: page.locator('.hero__actions a').nth(1),
    pause: page.locator('.hero__motion'),
  };
  await expect(parts.pause).toBeVisible({ timeout: 15_000 });
  const bottoms = {};
  for (const [name, el] of Object.entries(parts)) {
    await expect(el).toBeVisible();
    const box = await el.boundingBox();
    bottoms[name] = Math.round(box.y + box.height);
    expect(box.y, `${name} top`).toBeGreaterThanOrEqual(0);
  }
  test.info().annotations.push({ type: 'bottoms', description: `${JSON.stringify(bottoms)} of ${height}` });
  for (const [name, bottom] of Object.entries(bottoms)) expect(bottom, `${name} bottom`).toBeLessThanOrEqual(height);
  const covered = await page.evaluate(() =>
    [...document.querySelectorAll('.hero__actions a, .hero__motion, .hero__title')]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return [0.15, 0.5, 0.85].some((f) => {
          const hit = document.elementFromPoint(r.left + r.width * f, r.top + r.height / 2);
          return hit && !el.contains(hit) && !hit.contains(el);
        });
      })
      .map((el) => el.textContent.trim().slice(0, 30)),
  );
  expect(covered, 'covered by another element').toEqual([]);
});

test('Q3 the header never covers text while scrolling Home', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.hero__motion')).toBeVisible({ timeout: 15_000 });
  const height = page.viewportSize().height;
  const end = await page.evaluate(() => document.documentElement.scrollHeight);
  const found = [];
  for (let y = 0; y < end; y += Math.round(height / 6)) {
    await page.evaluate((to) => window.scrollTo({ top: to, behavior: 'instant' }), y);
    await frames(page, 3);
    const hit = await page.evaluate(() => {
      const header = document.querySelector('.site-header');
      const bar = header.classList.contains('is-covered') ? Number(header.style.getPropertyValue('--cover')) : 0;
      if (bar >= 0.9) return null; // the dark bar is on: text passes behind it
      const parts = [...header.querySelectorAll('.logo, .menu-toggle, .site-nav a')]
        .filter((e) => e.checkVisibility())
        .map((e) => e.getBoundingClientRect())
        .filter((r) => r.bottom > 0 && r.width);
      const walker = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const el = n.parentElement;
        if (!n.textContent.trim() || !el.checkVisibility() || el.closest('.visually-hidden')) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        for (const r of range.getClientRects()) {
          const over = parts.some(
            (p) => r.left < p.right - 1 && r.right > p.left + 1 && r.top < p.bottom - 1 && r.bottom > p.top + 1,
          );
          if (over) return { text: n.textContent.trim().slice(0, 40), bar };
        }
      }
      return null;
    });
    if (hit) found.push({ y, ...hit });
  }
  expect(found).toEqual([]);
});
