// Every control does what it says: menu, pause switch, sound switch, slider, carousel.
import { test, expect } from '@playwright/test';
import { DETAIL_PATHS, watch, frames } from '../lib/site.mjs';

const narrow = (page) => page.viewportSize().width < 1024;

test('menu: open, close, Escape, focus', async ({ page }) => {
  test.skip(!narrow(page), 'the menu button exists below 1024 px');
  const problems = watch(page);
  await page.goto('/kontakt/');
  const toggle = page.locator('.menu-toggle');
  const link = page.locator('#peamenuu a', { hasText: 'Ekspeditsioonid' });
  await expect(link).toBeHidden();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle).toHaveText(/Sulge menüü/);
  await expect(link).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(link).toBeHidden();
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(link).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();
  await toggle.click();
  await link.click();
  await expect(page).toHaveURL(/\/ekspeditsioonid\/$/);
  expect(problems).toEqual([]);
});

test('menu: the focused element is never hidden behind the open menu', async ({ page, browserName }) => {
  test.skip(!narrow(page), 'the menu button exists below 1024 px');
  test.skip(browserName === 'webkit', "Playwright's WebKit does not Tab to links");
  await page.goto('/');
  await page.locator('.menu-toggle').focus();
  await page.keyboard.press('Enter');
  const hidden = [];
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(150);
    const state = await page.evaluate(() => {
      const el = document.activeElement;
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return {
        open: document.querySelector('.menu-toggle').getAttribute('aria-expanded') === 'true',
        name: (el.textContent || '').trim().slice(0, 30),
        behindMenu: !!hit?.closest('.site-nav') && !el.closest('.site-nav'),
      };
    });
    if (state.open && state.behindMenu) hidden.push(state.name);
  }
  expect(hidden).toEqual([]);
});

test('pause switch stops and restarts the movement', async ({ page }) => {
  await page.goto('/');
  const button = page.locator('.hero__motion');
  await expect(button).toBeVisible({ timeout: 15_000 });
  const count = () => page.evaluate(() => window.__hero.frames);
  await expect.poll(count).toBeGreaterThan(3);
  await button.click();
  await expect(button).toHaveText(/Jätka liikumist/);
  await expect(page.locator('html')).toHaveClass(/motion-paused/);
  await page.waitForTimeout(400);
  const still = await count();
  await page.waitForTimeout(800);
  expect((await count()) - still, 'frames while paused').toBeLessThanOrEqual(1);
  await button.click();
  await expect(button).toHaveText(/Peata liikumine/);
  await expect.poll(count).toBeGreaterThan(still + 3);
});

test('sound: off at load, no AudioContext before a click, on and off', async ({ page }) => {
  await page.addInitScript(() => {
    window.__ctx = [];
    if (!window.AudioContext) return;
    window.AudioContext = class extends window.AudioContext {
      constructor() {
        super();
        window.__ctx.push(this);
      }
    };
  });
  const problems = watch(page);
  const requested = [];
  page.on('request', (r) => requested.push(r.url()));
  await page.goto('/kontakt/');
  await page.waitForTimeout(1000);
  if (!(await page.evaluate(() => !!window.AudioContext))) {
    test.info().annotations.push({ type: 'engine', description: 'no Web Audio: the button is removed' });
    await expect(page.locator('.sound-toggle')).toHaveCount(0);
    return;
  }
  expect(await page.evaluate(() => window.__ctx.length)).toBe(0);
  expect(requested.filter((u) => /sound-.*\.js/.test(u))).toEqual([]);
  if (narrow(page)) await page.locator('.menu-toggle').click();
  const button = page.locator('.sound-toggle');
  await expect(button).toHaveAccessibleName('Lülita heli sisse');
  await button.click();
  await expect(button).toHaveAccessibleName('Lülita heli välja');
  expect(await page.evaluate(() => window.__ctx.at(-1).state)).toBe('running');
  await button.click();
  await expect(button).toHaveAccessibleName('Lülita heli sisse');
  await expect.poll(() => page.evaluate(() => window.__ctx.at(-1).state), { timeout: 5000 }).toBe('suspended');
  expect(problems).toEqual([]);
});

const current = (page) =>
  page.evaluate(() => [...document.querySelectorAll('[data-slider-dot]')].findIndex((d) => d.ariaCurrent === 'true'));

test('slider: buttons, dots, arrow keys, swipe', async ({ page }) => {
  await page.goto('/');
  const track = page.locator('[data-slider-track]');
  await track.scrollIntoViewIfNeeded();
  const prev = page.locator('[data-slider-prev]');
  const next = page.locator('[data-slider-next]');
  const left = () => track.evaluate((t) => Math.round(t.scrollLeft));
  await expect(prev).toBeDisabled();
  await next.click();
  await expect.poll(left).toBeGreaterThan(50);
  await expect.poll(() => current(page)).toBe(1);
  await prev.click();
  await expect.poll(left).toBeLessThan(5);
  await page.locator('[data-slider-dot="2"]').click();
  await page.waitForTimeout(900);
  expect(await left()).toBeGreaterThan(50);
  await page.locator('[data-slider-dot="0"]').click();
  await expect.poll(left).toBeLessThan(5);
  await page.locator('.slide__cta').first().focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(left).toBeGreaterThan(50);
  await page.waitForTimeout(600);
  await page.keyboard.press('ArrowLeft');
  await expect.poll(left).toBeLessThan(5);
  // a swipe is native scrolling: move the track as a finger would and let the state follow
  await track.evaluate((t) => t.scrollBy({ left: t.clientWidth * 0.8, behavior: 'smooth' }));
  await expect.poll(() => current(page)).toBeGreaterThan(0);
  await expect(prev).toBeEnabled();
});

test('carousel: buttons, thumbnails, keys, swipe', async ({ page }) => {
  const problems = watch(page);
  await page.goto(DETAIL_PATHS[0]);
  const count = page.locator('[data-carousel-count]');
  const prev = page.locator('[data-carousel-prev]');
  const next = page.locator('[data-carousel-next]');
  const track = page.locator('[data-carousel-track]');
  const settled = async (n) => {
    await expect(count).toHaveText(`Pilt ${n} / 3`);
    await expect
      .poll(() => track.evaluate((t) => Math.round((t.scrollLeft / t.clientWidth) * 100) / 100))
      .toBeCloseTo(n - 1, 1);
    await page.waitForTimeout(150);
    await expect(count).toHaveText(`Pilt ${n} / 3`);
  };
  await settled(1);
  await expect(prev).toBeDisabled();
  await next.click();
  await settled(2);
  await next.click();
  await settled(3);
  await expect(next).toBeDisabled();
  await prev.click();
  await settled(2);
  await page.locator('[data-carousel-thumb="0"]').click();
  await settled(1);
  await page.locator('[data-carousel-thumb="2"]').click();
  await settled(3);
  await expect(page.locator('[data-carousel-thumb="2"]')).toHaveAttribute('aria-current', 'true');
  await track.focus();
  await page.keyboard.press('Home');
  await settled(1);
  await page.keyboard.press('ArrowRight');
  await settled(2);
  await page.keyboard.press('End');
  await settled(3);
  await page.keyboard.press('ArrowLeft');
  await settled(2);
  await track.evaluate((t) => t.scrollTo({ left: 0, behavior: 'smooth' }));
  await frames(page);
  await settled(1);
  expect(problems).toEqual([]);
});

// A real finger movement, sent through Chromium's input pipeline (Playwright has no swipe for other engines). The
// finger rests for a moment before it lifts: a headless browser can leave a flicked row resting between two pictures,
// also on a bare page without any script.
async function swipe(page, cdp, locator, direction) {
  await locator.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.waitForTimeout(500);
  const box = await locator.boundingBox();
  const y = Math.round(box.y + box.height / 2);
  const [from, to] = direction === 'left' ? [0.85, 0.15] : [0.15, 0.85];
  const point = (f) => [{ x: Math.round(box.x + box.width * f), y }];
  const move = async (f) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(f) });
    await page.waitForTimeout(16);
  };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(from) });
  for (let i = 1; i <= 10; i++) await move(from + ((to - from) * i) / 10);
  for (let i = 0; i < 8; i++) await move(to);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(1200);
}

test('a finger swipe moves the slider on Home and the pictures on every detail page', async ({ page, browserName }) => {
  test.skip(
    browserName !== 'chromium' || !test.info().project.use.hasTouch,
    'real touch input can be sent in Chromium touch sizes only',
  );
  const problems = watch(page);
  const cdp = await page.context().newCDPSession(page);
  await page.goto('/');
  const slider = page.locator('[data-slider-track]');
  const left = () => slider.evaluate((t) => Math.round(t.scrollLeft));
  await swipe(page, cdp, slider, 'left');
  const moved = await left();
  expect(moved, 'slider after a swipe to the left').toBeGreaterThan(50);
  await expect.poll(() => current(page)).toBeGreaterThan(0);
  await swipe(page, cdp, slider, 'right');
  expect(await left(), 'slider after a swipe back').toBeLessThan(moved);
  for (const url of DETAIL_PATHS) {
    await page.goto(url);
    const track = page.locator('[data-carousel-track]');
    const count = page.locator('[data-carousel-count]');
    await swipe(page, cdp, track, 'left');
    await expect(count, url).toHaveText('Pilt 2 / 3');
    await swipe(page, cdp, track, 'right');
    await expect(count, url).toHaveText('Pilt 1 / 3');
  }
  expect(problems).toEqual([]);
});
