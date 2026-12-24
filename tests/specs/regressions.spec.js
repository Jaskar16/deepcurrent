// Regression tests for faults found in review and testing.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { SITE_DIR, TARGET } from '../lib/env.mjs';
import { PAGES, DETAIL_PATHS, expeditions } from '../lib/site.mjs';

/** Holds a lazy script back until release() is called. */
async function hold(page, pattern) {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  let asked = false;
  await page.route(pattern, async (route) => {
    asked = true;
    await gate;
    await route.continue();
  });
  return { release: () => release(), asked: () => asked };
}

const atDonate = (page) =>
  page.locator('.donate').evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));

test('the README says what a form sends without JavaScript', async () => {
  test.skip(TARGET !== 'm3', 'module 3 only');
  const readme = readFileSync(path.join(SITE_DIR, 'README.md'), 'utf8');
  // the form posts to its own page when JavaScript is off: the README has to say so
  const sentence = readme.split(/(?<=\.)\s+/).find((s) => /without JavaScript/i.test(s) && /\bform\b/i.test(s));
  expect(sentence, 'a sentence about forms without JavaScript').toBeDefined();
  expect(sentence).toMatch(/\bsends\b.*\bform\b/i);
});

test('slider: "previous" works at once after stepping to the end', async ({ page }) => {
  test.skip(page.viewportSize().width < 1024, 'several slides are in view from 1024 px');
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const track = page.locator('[data-slider-track]');
    await track.scrollIntoViewIfNeeded();
    const next = page.locator('[data-slider-next]');
    for (let i = 0; i < 6 && (await next.isEnabled()); i++) {
      await next.click();
      await page.waitForTimeout(900);
    }
    const before = await track.evaluate((t) => t.scrollLeft);
    await page.locator('[data-slider-prev]').click();
    await page.waitForTimeout(900);
    const after = await track.evaluate((t) => t.scrollLeft);
    expect(before - after, `${width} px: one "previous" moves the slider back`).toBeGreaterThan(50);
  }
});

test('back on Home the slider starts at the first slide with the right buttons', async ({ page }) => {
  test.skip(page.viewportSize().width < 1024, 'several slides are in view from 1024 px');
  await page.setViewportSize({ width: 1920, height: 900 });
  const next = page.locator('[data-slider-next]');
  await page.goto('/');
  await page.locator('[data-slider-track]').scrollIntoViewIfNeeded();
  for (let i = 0; i < 6 && (await next.isEnabled()); i++) {
    await next.click();
    await page.waitForTimeout(900);
  }
  await expect(next).toBeDisabled();
  await page.locator('.site-header .logo').click();
  await page.waitForLoadState('load');
  await page.locator('[data-slider-track]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(900);
  expect(await page.locator('[data-slider-track]').evaluate((t) => t.scrollLeft)).toBe(0);
  await expect(page.locator('[data-slider-prev]'), '"previous" at the first slide').toBeDisabled();
  await expect(next, '"next" at the first slide').toBeEnabled();
});

test('a late hero script does not take the canvas from the donate seahorse', async ({ page }) => {
  const hero = await hold(page, /\/assets\/hero-dots-[^/]*\.js$/);
  await page.goto('/');
  await atDonate(page);
  await expect.poll(() => page.evaluate(() => window.__sea?.frames ?? 0), { timeout: 20_000 }).toBeGreaterThan(30);
  await expect.poll(hero.asked).toBe(true);
  await expect(page.locator('.donate .dots__canvas')).toHaveCount(1);
  hero.release();
  await expect.poll(() => page.evaluate(() => window.__hero?.state), { timeout: 20_000 }).toBe('running');
  await page.waitForTimeout(1000);
  const seen = await page.evaluate(() => {
    const stage = document.querySelector('.donate .dots__stage');
    const still = stage.querySelector('.dots__still');
    return { canvas: !!stage.querySelector('canvas'), still: getComputedStyle(still).visibility === 'visible' };
  });
  await page.screenshot({ path: test.info().outputPath('late-hero-donate.png') });
  expect(seen.canvas || seen.still, 'the seahorse is still on the page').toBe(true);
  // back at the top the hero takes the canvas and draws
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect(page.locator('.hero canvas.is-on')).toHaveCount(1);
  const start = await page.evaluate(() => window.__hero.frames);
  await expect.poll(() => page.evaluate(() => window.__hero.frames)).toBeGreaterThan(start + 20);
  // and the seahorse gets it back on the way down
  await atDonate(page);
  await expect(page.locator('.donate .dots__canvas')).toHaveCount(1);
});

test('reduced motion switched on while the hero loads stops it', async ({ page }) => {
  const hero = await hold(page, /\/assets\/hero-dots-[^/]*\.js$/);
  await page.goto('/');
  await expect.poll(hero.asked, { timeout: 10_000 }).toBe(true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  hero.release();
  await page.waitForTimeout(3000);
  const first = await page.evaluate(() => window.__hero?.frames ?? 0);
  await page.waitForTimeout(1500);
  const moved = (await page.evaluate(() => window.__hero?.frames ?? 0)) - first;
  expect(moved, 'frames drawn under reduced motion').toBeLessThanOrEqual(1);
});

test('reduced motion switched on before the seahorse is reached keeps it still', async ({ page }) => {
  await page.goto('/');
  await page.waitForLoadState('load');
  await page.waitForTimeout(2500);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await atDonate(page);
  await page.waitForTimeout(3000);
  const first = await page.evaluate(() => window.__sea?.frames ?? 0);
  await page.waitForTimeout(1500);
  const moved = (await page.evaluate(() => window.__sea?.frames ?? 0)) - first;
  expect(moved, 'frames drawn under reduced motion').toBeLessThanOrEqual(1);
});

test('stopped effects remove their page listeners', async ({ page }) => {
  await page.addInitScript(() => {
    window.__live = [];
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (type, fn, options) {
      const name = this === window ? 'window' : this === document ? 'document' : null;
      if (name && ['scroll', 'visibilitychange', 'dc:motion'].includes(type)) {
        const entry = { name, type, fn };
        window.__live.push(entry);
        options?.signal?.addEventListener('abort', () => window.__live.splice(window.__live.indexOf(entry), 1));
      }
      return add.call(this, type, fn, options);
    };
    const remove = EventTarget.prototype.removeEventListener;
    EventTarget.prototype.removeEventListener = function (type, fn, options) {
      const i = window.__live.findIndex((e) => e.type === type && e.fn === fn);
      if (i >= 0) window.__live.splice(i, 1);
      return remove.call(this, type, fn, options);
    };
  });
  const hero = await hold(page, /\/assets\/hero-dots-[^/]*\.js$/);
  await page.goto('/');
  await expect.poll(hero.asked, { timeout: 10_000 }).toBe(true);
  const count = () => page.evaluate(() => window.__live.map((e) => `${e.name} ${e.type}`));
  const before = (await count()).length;
  hero.release();
  await expect.poll(() => page.evaluate(() => window.__hero?.state), { timeout: 20_000 }).toBe('running');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => page.evaluate(() => window.__hero.state)).toBe('reduced-motion');
  const after = await count();
  expect(after.length, `listeners left: ${after.join(', ')}`).toBeLessThanOrEqual(before);
});

test('the focus ring has at least 3:1 contrast with its surroundings', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'focus set by a script draws no ring on buttons in this engine');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const low = new Map();
  let total = 0;
  for (const url of PAGES) {
    await page.goto(url);
    await page.keyboard.press('Tab');
    const found = await page.evaluate(() => {
      const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const rgba = (color) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
        return [r, g, b, a / 255];
      };
      const lum = ([r, g, b]) => {
        const c = [r, g, b].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      };
      // the ring is drawn outside the element: the colour behind it is whatever is painted just above the box
      const behind = (el) => {
        const r = el.getBoundingClientRect();
        const x = r.left + r.width / 2;
        const y = r.top >= 9 ? r.top - 8 : r.bottom + 8;
        for (const p of document.elementsFromPoint(x, y)) {
          if (p === el || el.contains(p)) continue;
          const s = getComputedStyle(p);
          if (s.backgroundImage !== 'none') return null; // over a gradient or picture: checked by eye
          const c = rgba(s.backgroundColor);
          if (c[3] > 0.95) return c;
        }
        return null;
      };
      const out = [];
      let measured = 0;
      for (const el of document.querySelectorAll('a[href], button, input, select, textarea, [tabindex="0"]')) {
        el.focus({ focusVisible: true });
        if (document.activeElement !== el || !el.matches(':focus-visible')) continue;
        const target = el.matches('.chip input, .amount input') ? el.nextElementSibling : el;
        const s = getComputedStyle(target);
        if (s.outlineStyle === 'none' || parseFloat(s.outlineWidth) === 0) continue;
        const bg = behind(target);
        if (!bg) continue;
        const [a, b] = [lum(rgba(s.outlineColor)), lum(bg)].sort((x, y) => y - x);
        const ratio = (a + 0.05) / (b + 0.05);
        measured++;
        if (ratio < 3) {
          const name = (el.textContent || el.getAttribute('aria-label') || el.name || el.tagName).trim().slice(0, 40);
          out.push({ name, ratio: Math.round(ratio * 100) / 100, ring: s.outlineColor, behind: bg.slice(0, 3) });
        }
      }
      return { out, measured };
    });
    total += found.measured;
    for (const f of found.out) low.set(`${url} "${f.name}"`, `${f.ratio} (ring ${f.ring} on ${f.behind})`);
  }
  // an engine that draws no ring for focus set by a script has measured nothing: not a pass
  test.skip(total === 0, 'no focus ring can be measured in this engine');
  expect([...low]).toEqual([]);
});

test('the error summary never links to a hidden field', async ({ page }) => {
  await page.goto('/registreerimine/');
  const form = page.locator('#annetusvorm');
  await page.locator('label:has(input[value="muu"])').click();
  await form.locator('#a-muu').fill('abc');
  await page.locator('label:has(input[value="uhekordne"])').click();
  await form.locator('#a-nousolek').check();
  // the e-mail stays empty (the name is optional on this form), so there are two errors
  await form.locator('[type="submit"]').click();
  await expect(form.locator('[data-form-summary] li a')).toHaveCount(2);
  await page.locator('label:has(input[name="summa"][value="60"])').click();
  await expect(form.locator('#a-muu')).toBeHidden();
  const hiddenTargets = await form
    .locator('[data-form-summary]')
    .evaluate((box) =>
      box.hidden
        ? []
        : [...box.querySelectorAll('li a')]
            .filter((a) => !document.querySelector(a.getAttribute('href')).checkVisibility())
            .map((a) => a.textContent),
    );
  expect(hiddenTargets).toEqual([]);
  // only the hidden field's line goes, the other error stays listed
  await expect(form.locator('[data-form-summary]')).toBeVisible();
  await expect(form.locator('[data-form-summary] li a')).toHaveCount(1);
  await expect(form.locator('[data-form-summary] li a')).toHaveAttribute('href', '#a-email');
  await expect(form.locator('[data-summary-title]')).toContainText('1 ');
});

test('a second click while the sound loads cancels it', async ({ page }) => {
  // listens to what really goes to the speakers: an analyser beside every connection to the output
  await page.addInitScript(() => {
    if (!window.AudioNode) return;
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (target, ...rest) {
      if (target instanceof AudioDestinationNode) {
        window.__out = this.context.createAnalyser();
        window.__context = this.context;
        connect.call(this, window.__out);
      }
      return connect.call(this, target, ...rest);
    };
    window.__level = () => {
      if (!window.__out) return 0;
      const data = new Float32Array(window.__out.fftSize);
      window.__out.getFloatTimeDomainData(data);
      return Math.max(...data.map(Math.abs));
    };
  });
  await page.goto('/kontakt/');
  test.skip(!(await page.evaluate(() => !!window.AudioContext)), 'no Web Audio in this engine');
  const sound = await hold(page, /\/assets\/sound-[^/]*\.js$/);
  if (page.viewportSize().width < 1024) await page.locator('.menu-toggle').click();
  const button = page.locator('.sound-toggle');
  await button.click();
  await expect.poll(sound.asked).toBe(true);
  await button.click();
  sound.release();
  const level = () => page.evaluate(() => window.__level());
  let loudest = 0;
  for (let i = 0; i < 10; i++) {
    await page.waitForTimeout(200);
    loudest = Math.max(loudest, await level());
  }
  expect.soft(loudest, 'nothing is heard after the second click').toBe(0);
  await expect(button).toHaveAccessibleName('Lülita heli sisse');
  await expect.poll(() => page.evaluate(() => window.__context?.state ?? 'none')).not.toBe('running');
  // control: a third click is heard, so the check above can fail
  await button.click();
  await expect.poll(level, { timeout: 10_000 }).toBeGreaterThan(0.001);
});

test('the carousel announces only the picture it goes to', async ({ page }) => {
  await page.goto(DETAIL_PATHS[0]);
  await page.locator('[data-carousel-thumb="2"]').scrollIntoViewIfNeeded();
  await page.evaluate(() => {
    const count = document.querySelector('[data-carousel-count]');
    const track = document.querySelector('[data-carousel-track]');
    window.__said = [];
    window.__moved = 0; // time of the last movement of the picture row
    track.addEventListener('scroll', () => (window.__moved = performance.now()), { passive: true });
    new MutationObserver(() =>
      window.__said.push({
        text: count.textContent,
        at: performance.now(),
        position: Math.round((track.scrollLeft / track.clientWidth) * 100) / 100,
      }),
    ).observe(count, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
  await page.locator('[data-carousel-thumb="2"]').click();
  await page.waitForTimeout(1500);
  const { said, moved } = await page.evaluate(() => ({ said: window.__said, moved: window.__moved }));
  expect(said.map((s) => s.text)).toEqual(['Pilt 3 / 3']);
  expect(said[0].position, 'announced when the row has arrived').toBeGreaterThanOrEqual(1.99);
  expect(moved, 'no movement after the announcement').toBeLessThanOrEqual(said[0].at + 20);
});

test('one press on "Anneta" sends the form right after typing an own amount', async ({ page }) => {
  await page.goto('/registreerimine/');
  const form = page.locator('#annetusvorm');
  await page.locator('label:has(input[value="uhekordne"])').click();
  await form.locator('#a-email').fill('mari@example.com');
  await form.locator('#a-nousolek').check();
  await page.locator('label:has(input[value="muu"])').click();
  await form.locator('#a-muu').fill('40');
  const button = form.locator('[type="submit"]');
  if (test.info().project.use.hasTouch) await button.tap();
  else await button.click();
  await expect(page.locator('#annetus [data-form-success]')).toBeVisible();
});

test('the location line never breaks inside a number or before "km"', async ({ page, browserName }) => {
  // the test walks through the widths itself, so once per engine is enough
  test.skip(page.viewportSize().width !== 375 && browserName !== 'firefox', 'run in the 375 px cell');
  test.slow(); // hundreds of window sizes: on a busy computer WebKit needs more than the usual 90 s
  const far = expeditions.filter((e) => /\d\s*km/.test(e.asukoht));
  expect(far.length, 'locations with a distance in the data').toBeGreaterThan(0);
  const urls = ['/ekspeditsioonid/', ...far.map((e) => `/ekspeditsioonid/${e.slug}/`)];
  const broken = {};
  for (const url of urls) {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto(url);
    await page.evaluate(() => document.fonts.ready);
    for (let width = 375; width <= 768; width++) {
      await page.setViewportSize({ width, height: 800 });
      const found = await page.evaluate(() => {
        const out = { checked: 0, broken: [] };
        const labels = [...document.querySelectorAll('dt')].filter((dt) => dt.textContent.trim() === 'Asukoht');
        for (const dd of labels.map((dt) => dt.nextElementSibling)) {
          // the line may be made of several text nodes: join them and remember where each letter lives
          const walker = document.createTreeWalker(dd, NodeFilter.SHOW_TEXT);
          const at = [];
          let text = '';
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            for (let i = 0; i < node.length; i++) at.push([node, i]);
            text += node.data;
          }
          for (const match of text.matchAll(/\d(?:[\d\s]*\d)?\s*km/g)) {
            const range = document.createRange();
            range.setStart(...at[match.index]);
            const [last, i] = at[match.index + match[0].length - 1];
            range.setEnd(last, i + 1);
            const lines = new Set([...range.getClientRects()].filter((r) => r.width).map((r) => Math.round(r.top)));
            if (!lines.size) continue; // hidden
            out.checked++;
            if (lines.size > 1) out.broken.push(match[0].replace(/\s/g, ' '));
          }
        }
        return out;
      });
      expect(found.checked, `${url} at ${width} px: distances on screen`).toBeGreaterThan(0);
      for (const text of found.broken) (broken[`${url} "${text}"`] ??= []).push(width);
    }
  }
  // one line per page and distance, with the widths at which it breaks
  expect(
    Object.entries(broken).map(([key, w]) => `${key}: ${w.length} widths, ${w[0]}-${w.at(-1)} px`),
    'broken distances',
  ).toEqual([]);
});

test('controls and their rows have touch-action: manipulation, everything else keeps every gesture', async ({
  page,
}) => {
  // computed styles only: no engine here has iOS's double-tap zoom
  const ROWS = '.slider-controls, .slider-dots, .carousel__bar, .carousel__thumbs';
  const rows = { '/': 2, [DETAIL_PATHS[0]]: 2 };
  for (const url of PAGES.filter((p) => !p.startsWith('/admin'))) {
    await page.goto(url);
    const found = await page.evaluate((ROWS) => {
      const of = (s) => [...document.querySelectorAll(s)].map((e) => [e, getComputedStyle(e).touchAction]);
      const name = ([e, v]) => `${e.tagName}.${e.className} ${v}`;
      return {
        controls: of(`a, button, label, input, select, textarea, summary, ${ROWS}`)
          .filter(([, v]) => v !== 'manipulation')
          .map(name),
        rows: document.querySelectorAll(ROWS).length,
        none: of('*')
          .filter(([, v]) => !['auto', 'manipulation'].includes(v))
          .map(name),
        tracks: of('html, body, [data-slider-track], [data-carousel-track]')
          .filter(([, v]) => v !== 'auto')
          .map(name),
        viewport: document.querySelector('meta[name="viewport"]').content,
      };
    }, ROWS);
    expect(found.controls, `${url}: controls and rows without manipulation`).toEqual([]);
    expect(found.none, `${url}: pinch zoom or scrolling switched off`).toEqual([]);
    expect(found.tracks, `${url}: the page and the swiped tracks keep every gesture`).toEqual([]);
    expect(found.viewport, url).toBe('width=device-width, initial-scale=1');
    if (rows[url]) expect(found.rows, `${url}: control rows`).toBe(rows[url]);
  }
});

test('slider: the right buttons at the start although the stylesheet is late', async ({ page }) => {
  test.skip(page.viewportSize().width < 1024, 'wrong only on a wide window');
  await page.setViewportSize({ width: 1920, height: 1080 });
  let held = 0;
  await page.route(/\/assets\/main-[^/]*\.css$/, async (route) => {
    held++;
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.continue();
  });
  await page.goto('/');
  expect(held, 'the stylesheet was held back').toBe(1);
  expect(await page.locator('[data-slider-track]').evaluate((t) => t.scrollLeft)).toBe(0);
  await expect(page.locator('[data-slider-prev]'), '"previous" at the first slide').toBeDisabled();
  await expect(page.locator('[data-slider-next]'), '"next" at the first slide').toBeEnabled();
  await expect(page.locator('[data-slider-dot="0"]')).toHaveAttribute('aria-current', 'true');
});
