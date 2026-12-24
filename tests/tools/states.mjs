// Menu, hover, focus and form states compared between an older build (BASE_DIR, a module 3 folder
// with dist/) and the build under test. Pictures that differ are saved in results/states/.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from '@playwright/test';
import { DIST, PORT } from '../lib/env.mjs';
import { serve } from '../lib/server.mjs';

if (!process.env.BASE_DIR) throw new Error('set BASE_DIR to the older module 3 folder (with dist/)');
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'results', 'states');
mkdirSync(out, { recursive: true });

const builds = { base: path.resolve(process.env.BASE_DIR, 'dist'), now: DIST };
const servers = [];
const urls = {};
let port = PORT + 2;
for (const [name, dist] of Object.entries(builds)) {
  servers.push(await serve(dist, port));
  urls[name] = `http://127.0.0.1:${port++}`;
}

const both = (selector) => [
  [`hover ${selector}`, (p) => p.locator(selector).first().hover()],
  [`focus ${selector}`, (p) => p.locator(selector).first().focus()],
];
const fill = async (page) => {
  for (const button of await page.locator('form[data-form] [type="submit"]').all()) await button.click();
};
const pick = (page, name, value) => page.locator(`label:has(input[name="${name}"][value="${value}"])`).click();
const sent = {
  '#kontaktivorm': async (p) => {
    await p.locator('#k-nimi').fill('Mari Maasikas');
    await p.locator('#k-email').fill('mari@example.com');
    await pick(p, 'teema', 'uldine');
    await p.locator('#k-sonum').fill('Tere, soovin lisainfot.');
    await p.locator('#k-nousolek').check();
  },
  '#registreerimisvorm': async (p) => {
    await p.locator('#r-ekspeditsioon').selectOption({ index: 1 });
    await p.locator('#r-nimi').fill('Mari Maasikas');
    await p.locator('#r-email').fill('mari@example.com');
    await pick(p, 'kogemus', 'algaja');
    await p.locator('#r-vanus').check();
    await p.locator('#r-nousolek').check();
  },
  '#annetusvorm': async (p) => {
    await pick(p, 'summa', '25');
    await pick(p, 'sagedus', 'uhekordne');
    await p.locator('#a-email').fill('mari@example.com');
    await p.locator('#a-nousolek').check();
  },
};

function states(width) {
  const narrow = width < 1024;
  return [
    ...(narrow
      ? [
          ['/', 'menu open', (p) => p.locator('.menu-toggle').click()],
          ['/kontakt/', 'menu open light', (p) => p.locator('.menu-toggle').click()],
        ]
      : [...both('.site-nav__list a'), ...both('.site-nav__cta')].map(([n, a]) => ['/kontakt/', n, a])),
    ...[...both('.hero__actions .btn--primary'), ...both('.hero__actions .btn--outline')].map(([n, a]) => ['/', n, a]),
    ...[
      ...both('.exp-card__title a'),
      ...both('.exp-card__cta'),
      ...both('.slide__cta'),
      ...both('.donate .btn--coral'),
      ...both('.text-link'),
      ...both('.slider-btn[data-slider-next]'),
    ].map(([n, a]) => ['/', n, a]),
    ...[
      ...both('.exp-row__title a'),
      ...both('.exp-row .btn--ghost'),
      ...both('.chips .chip:nth-of-type(2)'),
      ...both('#f-jarjesta'),
      ...both('.site-footer a'),
    ].map(([n, a]) => ['/ekspeditsioonid/', n, a]),
    ...[...both('#k-nimi'), ...both('#k-sonum'), ...both('#kontaktivorm [type="submit"]')].map(([n, a]) => [
      '/kontakt/',
      n,
      a,
    ]),
    ...[
      ...both('.part-links a'),
      ...both('#r-ekspeditsioon'),
      ...both('#registreerimisvorm [type="submit"]'),
      ...both('#annetusvorm [type="submit"]'),
    ].map(([n, a]) => ['/registreerimine/', n, a]),
    ['/kontakt/', 'errors contact', fill],
    ['/registreerimine/', 'errors register', (p) => p.locator('#registreerimisvorm [type="submit"]').click()],
    ['/registreerimine/', 'errors donate', (p) => p.locator('#annetusvorm [type="submit"]').click()],
    ...Object.entries(sent).map(([form, make]) => [
      form === '#kontaktivorm' ? '/kontakt/' : '/registreerimine/',
      `success ${form.slice(1)}`,
      async (p) => {
        await make(p);
        await p.locator(`${form} [type="submit"]`).click();
        await p.locator(form).waitFor({ state: 'hidden' });
      },
    ]),
  ];
}

// the pictures of both engines are compared in Chromium: Playwright's WebKit has no OffscreenCanvas
const comparer = await chromium.launch();
const diffPage = await comparer.newPage();
const differing = (a, b) =>
  diffPage.evaluate(
    async ([x, y]) => {
      const load = async (s) => createImageBitmap(await (await fetch(`data:image/png;base64,${s}`)).blob());
      const [i, j] = await Promise.all([load(x), load(y)]);
      const data = (img) => {
        const c = new OffscreenCanvas(img.width, img.height).getContext('2d');
        c.drawImage(img, 0, 0);
        return c.getImageData(0, 0, img.width, img.height).data;
      };
      const p = data(i);
      const q = data(j);
      let n = 0;
      for (let k = 0; k < p.length; k += 4)
        if (Math.abs(p[k] - q[k]) + Math.abs(p[k + 1] - q[k + 1]) + Math.abs(p[k + 2] - q[k + 2]) > 6) n++; // up to 6 of 765: edge smoothing noise
      return n;
    },
    [a.toString('base64'), b.toString('base64')],
  );

const report = [];
for (const type of [chromium, webkit]) {
  const browser = await type.launch();
  for (const width of [390, 1440]) {
    const options =
      width === 390
        ? { viewport: { width, height: 844 }, hasTouch: true, deviceScaleFactor: 1 }
        : { viewport: { width, height: 900 } };
    for (const [url, name, act] of states(width)) {
      const shots = {};
      for (const [build, base] of Object.entries(urls)) {
        const context = await browser.newContext({ ...options, reducedMotion: 'reduce', baseURL: base });
        const page = await context.newPage();
        page.setDefaultTimeout(5000);
        try {
          await page.goto(url);
          await page.evaluate(() => document.fonts.ready);
          await page.waitForLoadState('networkidle');
          await act(page);
          await page.waitForTimeout(350);
          shots[build] = await page.screenshot({ animations: 'disabled' });
        } catch (e) {
          shots[build] = e.message.split('\n')[0];
        }
        await context.close();
      }
      const id = `${type.name()}-${width}-${name}`;
      if (typeof shots.base === 'string' || typeof shots.now === 'string') {
        report.push({ id, result: 'not run', why: [shots.base, shots.now].filter((s) => typeof s === 'string')[0] });
        continue;
      }
      const pixels = shots.base.equals(shots.now) ? 0 : await differing(shots.base, shots.now);
      report.push({ id, result: pixels ? 'differs' : 'same', pixels });
      if (pixels) {
        const file = id.replace(/[^a-z0-9-]+/gi, '_');
        for (const build of ['base', 'now']) writeFileSync(path.join(out, `${file}-${build}.png`), shots[build]);
      }
    }
  }
  await browser.close();
}
await comparer.close();
servers.forEach((s) => s.close());
writeFileSync(path.join(out, 'states.json'), JSON.stringify(report, null, 1));
const count = (r) => report.filter((x) => x.result === r).length;
console.log(`${report.length} states: ${count('same')} same, ${count('differs')} differ, ${count('not run')} not run`);
for (const r of report.filter((x) => x.result !== 'same')) console.log(`${r.result} ${r.id} ${r.pixels ?? r.why}`);
