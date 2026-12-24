// One journey with the keyboard only: Home, list, filter, detail, registration, submit.
import { test, expect } from '@playwright/test';
import { watch } from '../lib/site.mjs';

async function focusState(page) {
  // a scroll to the focused element may still be running
  await page.waitForTimeout(120);
  return page.evaluate(() => {
    const el = document.activeElement;
    const ringed = el.matches('.chip input, .amount input') ? el.nextElementSibling : el;
    const s = getComputedStyle(ringed);
    const r = ringed.getBoundingClientRect();
    const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2));
    const y = Math.min(innerHeight - 1, Math.max(0, r.top + Math.min(r.height / 2, 12)));
    const hit = document.elementFromPoint(x, y);
    return {
      name: `${el.tagName} ${el.id || (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30)}`,
      ring: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2,
      onScreen: r.bottom > 0 && r.top < innerHeight,
      covered: !!hit?.closest('.site-header') && !el.closest('.site-header'),
    };
  });
}

async function tabTo(page, selector, seen, max = 60) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    seen.push(await focusState(page));
    if (await page.evaluate((s) => document.activeElement.matches(s), selector)) return;
  }
  throw new Error(`Tab never reached ${selector}`);
}

test('keyboard only from Home to a sent registration', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', "Playwright's WebKit does not Tab to links");
  test.setTimeout(150_000);
  const seen = [];
  const problems = watch(page);
  page.on('pageerror', () =>
    test.info().annotations.push({ type: 'error-at', description: `${page.url()} after ${seen.length} stops` }),
  );

  await page.goto('/');
  await tabTo(page, '.hero__actions a[href="/ekspeditsioonid/"]', seen);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/ekspeditsioonid\/$/);
  if (page.viewportSize().width < 768) {
    await tabTo(page, '[data-filters-toggle]', seen);
    await page.keyboard.press('Enter');
  }
  await tabTo(page, '#f-asukoht', seen);
  await page.keyboard.type('Vaikne');
  await expect(page).toHaveURL(/asukoht=vaikne-ookean/);
  await tabTo(page, '.exp-row__title a', seen);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/ekspeditsioonid\/[a-z-]+\/$/);
  // Known limit (module 4 README): a key pressed in the instant the new page appears makes Chrome cancel the photo
  // transition and log "Transition was aborted". The page itself opens as usual, so this reader waits a moment first.
  await page.waitForTimeout(1200);
  await tabTo(page, '.facts-panel__actions .btn--primary', seen);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/registreerimine\/\?ekspeditsioon=/);
  await tabTo(page, '#r-nimi', seen);
  await page.keyboard.type('Mari Maasikas');
  await tabTo(page, '#r-email', seen);
  await page.keyboard.type('mari@example.com');
  await tabTo(page, '[name="kogemus"]', seen);
  await page.keyboard.press('Space');
  await tabTo(page, '#r-vanus', seen);
  await page.keyboard.press('Space');
  await tabTo(page, '#r-nousolek', seen);
  await page.keyboard.press('Space');
  await tabTo(page, '#registreerimisvorm [type="submit"]', seen);
  await page.keyboard.press('Enter');
  await expect(page.locator('#ekspeditsioon [data-form-success]')).toBeFocused();
  const bad = seen.filter((s) => !s.name.startsWith('BODY') && (!s.ring || !s.onScreen || s.covered));
  test.info().annotations.push({ type: 'stops', description: String(seen.length) });
  expect(bad).toEqual([]);
  const where = test
    .info()
    .annotations.filter((a) => a.type === 'error-at')
    .map((a) => a.description);
  expect(problems, where.join(', ')).toEqual([]);
});
