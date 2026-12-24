// Records one walk through the whole site at real speed, at 390 x 844 and 1440 x 900, then checks that
// the video plays and is not black.  VIDEO_DIR = where to put the files (default results/video).
import { mkdirSync, renameSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { BASE_URL, OWN_SERVER } from '../lib/env.mjs';
import { serve } from '../lib/server.mjs';
import { GPU_ARGS } from '../lib/gpu.mjs';
import { expeditions } from '../lib/site.mjs';

const out = path.resolve(
  process.env.VIDEO_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'results', 'video'),
);
mkdirSync(out, { recursive: true });
const server = OWN_SERVER ? await serve() : null;
const browser = await chromium.launch({ channel: 'chromium', args: GPU_ARGS });

const sizes = {
  390: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  1440: { viewport: { width: 1440, height: 900 } },
};

for (const [name, options] of Object.entries(sizes)) {
  const size = options.viewport;
  const context = await browser.newContext({ ...options, recordVideo: { dir: out, size } });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const wait = (ms) => page.waitForTimeout(ms);
  const go = async (url) => {
    await page.goto(BASE_URL + url);
    await wait(1500);
  };
  const scrollTo = (selector) =>
    page
      .locator(selector)
      .first()
      .evaluate((e) => e.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  // scroll like a reader: a few pixels per frame
  const read = async (perFrame = name === '390' ? 9 : 11) => {
    await page.evaluate(
      (step) =>
        new Promise((done) => {
          const next = () => {
            const before = scrollY;
            window.scrollBy({ top: step, behavior: 'instant' });
            if (scrollY === before) done();
            else requestAnimationFrame(next);
          };
          requestAnimationFrame(next);
        }),
      perFrame,
    );
    await wait(1500);
  };
  const click = async (selector, ms = 1200) => {
    await page.locator(selector).first().click();
    await wait(ms);
  };

  // Home: dots, pause, depth, slider, sound, menu
  await go('/');
  await wait(2500);
  await page.mouse.move(size.width * 0.6, size.height * 0.4, { steps: 30 });
  await wait(800);
  await read(5);
  await click('.donate .dots__motion', 1500);
  await click('.donate .dots__motion', 1500);
  await scrollTo('[data-slider-track]');
  await wait(1000);
  await click('[data-slider-next]');
  await click('[data-slider-next]');
  await click('[data-slider-prev]');
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  await wait(2500);
  await click('.hero__motion', 1500);
  await click('.hero__motion', 1000);
  if (name === '390') {
    await click('.menu-toggle');
    await click('.sound-toggle', 2000);
    await click('.sound-toggle');
    await page.keyboard.press('Escape');
    await wait(800);
  } else {
    await click('.sound-toggle', 2000);
    await click('.sound-toggle');
  }

  // List: filters, sorting, empty state, photo transition
  await go('/ekspeditsioonid/');
  await read(14);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  await wait(1200);
  if (name === '390') await click('[data-filters-toggle]');
  await page.locator('#f-asukoht').selectOption('atlandi-ookean');
  await wait(1200);
  await page.locator('#f-jarjesta').selectOption('sugavus');
  await wait(1500);
  await click('label.chip:has(input[value="suvikud"])', 1500);
  await click('[data-filters-clear]', 1500);
  await scrollTo('.exp-row');
  await wait(1200);
  await click('.exp-row__title a', 2500);
  // Detail: carousel, depth pin, Back
  await click('[data-carousel-next]');
  await click('[data-carousel-thumb="2"]');
  await click('[data-carousel-prev]');
  await read(12);
  await page.goBack();
  await wait(2500);
  for (const e of expeditions) {
    await go(`/ekspeditsioonid/${e.slug}/`);
    await read(28);
  }

  // Contact: errors, then success
  await go('/kontakt/');
  await click('#kontaktivorm [type="submit"]', 2000);
  await page.locator('#k-nimi').pressSequentially('Mari Maasikas', { delay: 40 });
  await page.locator('#k-email').pressSequentially('mari@example.com', { delay: 40 });
  await click('label:has(input[value="uldine"])', 500);
  await page.locator('#k-sonum').pressSequentially('Tere, soovin lisainfot.', { delay: 30 });
  await page.locator('#k-nousolek').check();
  await click('#kontaktivorm [type="submit"]', 2500);

  // Registration: errors, rolling total, success
  await go('/registreerimine/');
  await click('#registreerimisvorm [type="submit"]', 2000);
  await page.locator('#r-ekspeditsioon').selectOption(expeditions[0].slug);
  await wait(800);
  await scrollTo('#r-osalejad');
  await page.locator('#r-osalejad').fill('3');
  await wait(400);
  await scrollTo('[data-sum-total]');
  await page.locator('#r-osalejad').fill('2');
  await wait(1200);
  await page.locator('#r-nimi').pressSequentially('Mari Maasikas', { delay: 40 });
  await page.locator('#r-email').pressSequentially('mari@example.com', { delay: 40 });
  await click('label:has(input[value="algaja"])', 400);
  await page.locator('#r-vanus').check();
  await page.locator('#r-nousolek').check();
  await click('#registreerimisvorm [type="submit"]', 2500);
  await scrollTo('#annetus');
  await click('#annetusvorm [type="submit"]', 2000);
  await click('label:has(input[value="60"])', 600);
  await click('label:has(input[value="igakuine"])', 600);
  await page.locator('#a-email').pressSequentially('mari@example.com', { delay: 40 });
  await page.locator('#a-nousolek').check();
  await click('#annetusvorm [type="submit"]', 2500);

  // 404
  await go('/seda-lehte-ei-ole');
  await wait(9000);
  await read(10);

  const video = page.video();
  await context.close();
  const file = path.join(out, `m3-walkthrough-${name}.webm`);
  renameSync(await video.path(), file);

  // does it play, and is there a picture?
  const check = await browser.newPage();
  await check.route('http://video.test/**', (route) =>
    route.request().url().endsWith('.webm')
      ? route.fulfill({ body: readFileSync(file), contentType: 'video/webm' })
      : route.fulfill({ body: '<video muted></video>', contentType: 'text/html' }),
  );
  await check.goto('http://video.test/');
  const result = await check.evaluate(async () => {
    const v = document.querySelector('video');
    const once = (event) => new Promise((r) => v.addEventListener(event, r, { once: true }));
    // loaded whole first: a file served without byte ranges can't be searched, and every frame would be the first one
    v.src = URL.createObjectURL(await (await fetch('/video.webm')).blob());
    await once('loadedmetadata');
    if (!Number.isFinite(v.duration)) {
      v.currentTime = 1e7;
      await once('seeked');
    }
    const duration = v.duration;
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 100;
    const g = canvas.getContext('2d');
    const means = [];
    for (let i = 1; i <= 12; i++) {
      v.currentTime = (duration * i) / 13;
      await once('seeked');
      g.drawImage(v, 0, 0, 160, 100);
      const d = g.getImageData(0, 0, 160, 100).data;
      let sum = 0;
      for (let k = 0; k < d.length; k += 4) sum += 0.21 * d[k] + 0.72 * d[k + 1] + 0.07 * d[k + 2];
      means.push(Math.round(sum / (d.length / 4)));
    }
    return { duration: Math.round(duration), means };
  });
  await check.close();
  // twelve equal frames mean a frozen picture or a video that can't be searched, a very dark one a black screen
  if (new Set(result.means).size < 3 || Math.max(...result.means) < 16) process.exitCode = 1;
  console.log(`${file}: ${result.duration} s, ${statSync(file).size} bytes, brightness of 12 frames ${result.means}`);
}
await browser.close();
server?.close();
