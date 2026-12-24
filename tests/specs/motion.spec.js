// Dark colour scheme, reduced motion, every effect ends in the right state.
import { test, expect } from '@playwright/test';
import { TARGET } from '../lib/env.mjs';
import { PAGES, MISSING, DETAIL_PATHS, LIST_ROWS, expeditions, watch, slowScroll, frames } from '../lib/site.mjs';

const M3_FORMS = 'module 3 only: module 4 answers its forms from the server (m4-forms.spec.js)';

test('a dark colour scheme changes nothing', async ({ page }) => {
  test.setTimeout(180_000);
  const changed = [];
  for (const url of PAGES) {
    const shot = async (colorScheme) => {
      await page.emulateMedia({ reducedMotion: 'reduce', colorScheme });
      await page.goto(url);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForLoadState('networkidle');
      await frames(page, 4);
      return page.screenshot({ animations: 'disabled' });
    };
    // Two pictures of one page are not always identical (edge smoothing on round buttons), so a few pairs are taken.
    // A real change in the dark scheme would leave no dark picture equal to any light one.
    const lights = [await shot('light')];
    let same = false;
    for (let i = 0; i < 4 && !same; i++) {
      const dark = await shot('dark');
      same = lights.some((light) => light.equals(dark));
      if (!same) lights.push(await shot('light'));
    }
    if (!same) changed.push(url);
    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'light only');
  }
  expect(changed).toEqual([]);
});

test('reduced motion: no canvas, no movement, end states shown', async ({ page }) => {
  test.setTimeout(150_000);
  const requested = [];
  page.on('request', (r) => requested.push(r.url()));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const url of ['/', '/ekspeditsioonid/', DETAIL_PATHS[0], MISSING]) {
    await page.goto(url);
    await slowScroll(page, { back: false });
    await page.waitForTimeout(700);
    const state = await page.evaluate(() => ({
      canvas: document.querySelectorAll('canvas').length,
      // a pin or number still waiting at its start would be drawn moved or see-through
      waiting: [...document.querySelectorAll('[data-sink] .depth-scale__sink, [data-sink-num]')].filter((e) => {
        const c = getComputedStyle(e);
        return e.matches('[data-sink-num]') ? c.webkitTextFillColor === 'rgba(0, 0, 0, 0)' : c.transform !== 'none';
      }).length,
      running: document
        .getAnimations()
        .filter((a) => a.playState === 'running' && a.effect.getComputedTiming().duration > 20)
        .map((a) => a.animationName || a.transitionProperty || 'script'),
      pause: [...document.querySelectorAll('.hero__motion, .dots__motion')].filter((b) => !b.hidden).length,
    }));
    expect(state, url).toEqual({ canvas: 0, waiting: 0, running: [], pause: 0 });
  }
  expect(requested.filter((u) => /\/assets\/(hero-dots|dots-gl|dot-seahorse)/.test(u))).toEqual([]);
  await page.goto('/');
  const hero = await page.locator('.hero').boundingBox();
  expect(hero.height).toBeLessThan(page.viewportSize().height * 1.25);
});

test('reduced motion on the form pages: no price roll, no ring', async ({ page }) => {
  test.skip(TARGET !== 'm3', M3_FORMS);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const still = () =>
    page.evaluate(() => ({
      canvas: document.querySelectorAll('canvas').length,
      rolling: document.querySelectorAll('.roll, .is-rolling').length,
      running: document
        .getAnimations()
        .filter((a) => a.playState === 'running' && a.effect.getComputedTiming().duration > 20)
        .map((a) => a.animationName || a.transitionProperty || 'script'),
    }));
  // remembers every ring or rolling copy that is ever added, however short
  const record = () =>
    page.evaluate(() => {
      window.__added = [];
      new MutationObserver((list) => {
        for (const m of list)
          for (const n of m.addedNodes)
            if (/ring|roll/.test(n.getAttribute?.('class') || '')) window.__added.push(n.getAttribute('class'));
      }).observe(document.body, { childList: true, subtree: true });
    });
  const nothing = { canvas: 0, rolling: 0, running: [] };
  await page.goto(`/registreerimine/?ekspeditsioon=${expeditions[0].slug}`);
  await record();
  await page.locator('#r-osalejad').fill('3');
  expect(await still(), 'after the price changed').toEqual(nothing);
  await expect(page.locator('[data-sum-total]')).toHaveCSS('opacity', '1');
  await page.locator('#r-nimi').fill('Mari Maasikas');
  await page.locator('#r-email').fill('mari@example.com');
  await page.locator('label:has([value="algaja"])').click();
  await page.locator('#r-vanus').check();
  await page.locator('#r-nousolek').check();
  await page.locator('#registreerimisvorm [type="submit"]').click();
  await expect(page.locator('#ekspeditsioon [data-form-success]')).toBeVisible();
  await page.waitForTimeout(500);
  expect(await still(), 'after the registration was sent').toEqual(nothing);
  expect(await page.evaluate(() => window.__added)).toEqual([]);

  await page.goto('/registreerimine/');
  await record();
  await page.locator('#annetusvorm label:has([name="summa"][value="60"])').click();
  await page.locator('#annetusvorm label:has([name="sagedus"][value="uhekordne"])').click();
  await page.locator('#a-email').fill('mari@example.com');
  await page.locator('#a-nousolek').check();
  await page.locator('#annetusvorm [type="submit"]').click();
  await expect(page.locator('#annetusvorm').locator('xpath=..').locator('[data-form-success]')).toBeVisible();
  await page.waitForTimeout(500);
  expect(await still(), 'after the donation was sent').toEqual(nothing);
  expect(await page.evaluate(() => window.__added)).toEqual([]);

  await page.goto('/kontakt/');
  await record();
  await page.locator('#k-nimi').fill('Mari Maasikas');
  await page.locator('#k-email').fill('mari@example.com');
  await page.locator('label:has(input[value="uldine"])').click();
  await page.locator('#k-sonum').fill('Tere, soovin lisainfot.');
  await page.locator('#k-nousolek').check();
  await page.locator('#kontaktivorm [type="submit"]').click();
  await expect(page.locator('#kontaktivorm').locator('xpath=..').locator('[data-form-success]')).toBeVisible();
  await page.waitForTimeout(500);
  expect(await still(), 'after the message was sent').toEqual(nothing);
  expect(await page.evaluate(() => window.__added)).toEqual([]);
});

test('depth pins and numbers end at the true depth, also after reload and Back', async ({ page }) => {
  const problems = watch(page);
  const depth = async () => {
    const nums = page.locator('[data-sink-num]');
    for (let i = 0; i < (await nums.count()); i++) {
      await nums.nth(i).scrollIntoViewIfNeeded();
      await page.waitForTimeout(150);
    }
    await page.waitForTimeout(1600);
    return page.evaluate(
      () =>
        [...document.querySelectorAll('[data-sink]')].filter((block) => {
          const n = block.querySelector('[data-sink-num]');
          if (!n) return false;
          const covered = getComputedStyle(n).webkitTextFillColor === 'rgba(0, 0, 0, 0)';
          return covered || n.textContent.replace(/\D/g, '') !== block.dataset.sink;
        }).length,
    );
  };
  await page.goto('/');
  expect(await depth()).toBe(0);
  await page.reload();
  expect(await depth()).toBe(0);
  await page.goto(DETAIL_PATHS[1]);
  expect(await depth()).toBe(0);
  await page.goBack();
  expect(await depth()).toBe(0);
  expect(problems).toEqual([]);
});

test('depth gauge follows the scroll and its ring ends', async ({ page }) => {
  test.skip(page.viewportSize().width < 1200, 'the gauge is shown from 1200 px');
  await page.goto('/');
  await expect(page.locator('.gauge [data-gauge-value]')).toHaveText(/^0/);
  await page.waitForTimeout(600);
  await page.locator('#ajakava').evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect
    .poll(() => page.evaluate(() => document.querySelector('.gauge__ring').getAnimations().length))
    .toBeGreaterThan(0);
  await page.waitForTimeout(1600);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.gauge__ring')).opacity)).toBe('0');
  await page.evaluate(() => window.scrollTo({ top: 1e7, behavior: 'instant' }));
  await expect
    .poll(async () => (await page.locator('[data-gauge-value]').innerText()).replace(/\D/g, ''))
    .toBe('11000');
});

test('photo grows into the detail page and Back returns to a whole list', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/ekspeditsioonid/');
  const e = [...expeditions].sort((a, b) => a.algus.localeCompare(b.algus))[0];
  await page.locator(`.exp-row__title a[href="/ekspeditsioonid/${e.slug}/"]`).click();
  await expect(page).toHaveURL(new RegExp(e.slug));
  await expect(page.locator('h1')).toHaveText(e.nimi);
  await page.waitForTimeout(900);
  const named = () =>
    page.evaluate(
      () =>
        [...document.querySelectorAll('main *')].filter((el) =>
          String(getComputedStyle(el).viewTransitionName || '').startsWith('expedition'),
        ).length,
    );
  expect(await named(), 'transition name left on the detail page').toBe(0);
  await page.goBack();
  await expect(page.locator('.exp-row:visible')).toHaveCount(LIST_ROWS);
  await page.waitForTimeout(900);
  expect(await named(), 'transition name left on the list').toBe(0);
  expect(problems).toEqual([]);
});

test('mascot sways and stops with the pause button', async ({ page, browserName }) => {
  await page.goto('/');
  await expect(page.locator('.hero__motion')).toBeVisible({ timeout: 15_000 });
  const mascot = page.locator('.mascot--hello .mascot__img');
  await mascot.scrollIntoViewIfNeeded();
  const running = () => mascot.evaluate((e) => e.getAnimations().filter((a) => a.playState === 'running').length);
  await expect.poll(running).toBeGreaterThan(0);
  await page.locator('.donate__mascot').scrollIntoViewIfNeeded();
  await expect(page.locator('.donate .dots__motion')).toBeVisible({ timeout: 15_000 });
  await page.locator('.donate .dots__motion').click();
  await mascot.scrollIntoViewIfNeeded();
  await expect.poll(running).toBe(0);
  const animated = await page
    .locator('.slide img')
    .first()
    .evaluate((i) => getComputedStyle(i).animationName);
  test.info().annotations.push({ type: 'slide-animation', description: `${browserName}: ${animated}` });
});

test('the price roll ends on the true value and the form ring leaves', async ({ page }) => {
  test.skip(TARGET !== 'm3', M3_FORMS);
  await page.goto(`/registreerimine/?ekspeditsioon=${expeditions[0].slug}`);
  await page.locator('#r-osalejad').fill('3');
  await page.locator('#r-osalejad').fill('2');
  await page.waitForTimeout(900);
  const shown = await page.evaluate(() => {
    const el = document.querySelector('[data-sum-total]');
    return { text: el.textContent.replace(/\D/g, ''), opacity: getComputedStyle(el).opacity };
  });
  expect(shown).toEqual({ text: String(expeditions[0].hind_eur * 2), opacity: '1' });
  await page.locator('#r-nimi').fill('Mari Maasikas');
  await page.locator('#r-email').fill('mari@example.com');
  await page.locator('label:has([value="algaja"])').click();
  await page.locator('#r-vanus').check();
  await page.locator('#r-nousolek').check();
  await page.evaluate(() => {
    window.__rings = [];
    new MutationObserver((list) => {
      for (const m of list)
        for (const n of m.addedNodes) if (/ring/.test(n.getAttribute?.('class') || '')) window.__rings.push(n);
    }).observe(document.body, { childList: true, subtree: true });
  });
  await page.locator('#registreerimisvorm [type="submit"]').click();
  await expect(page.locator('#ekspeditsioon [data-form-success]')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__rings.length)).toBe(1);
  await expect.poll(() => page.evaluate(() => window.__rings[0].isConnected)).toBe(false);
});

test('reload and Back in the middle of Home give a finished page', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/');
  await page.waitForTimeout(800);
  await page.locator('#ajakava').evaluate((e) => e.scrollIntoView({ behavior: 'instant' }));
  await page.waitForTimeout(500);
  const y = await page.evaluate(() => scrollY);
  await page.reload();
  await page.waitForTimeout(2500);
  await expect(page.locator('#ajakava-title')).toBeInViewport();
  expect(Math.abs((await page.evaluate(() => scrollY)) - y)).toBeLessThan(60);
  await page.goto('/kontakt/');
  await page.goBack();
  await page.waitForTimeout(2500);
  await expect(page.locator('#ajakava-title')).toBeInViewport();
  expect(problems).toEqual([]);
});
