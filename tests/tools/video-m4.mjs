// Records module 4 at real speed at 390 x 844 and 1440 x 900: Home, the list with search and filter, a detail page,
// one real registration with its success page, and that record in the admin. Then checks that each video plays and
// is not black.  node lib/run-m4.mjs video-m4.mjs        VIDEO_DIR = where to put the files (default results/video)
import { mkdirSync, renameSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { PORT } from '../lib/env.mjs';
import { ADMIN, startM4 } from '../lib/m4.mjs';
import { GPU_ARGS } from '../lib/gpu.mjs';

const out = path.resolve(
  process.env.VIDEO_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'results', 'video'),
);
mkdirSync(out, { recursive: true });
const app = await startM4({ port: PORT });
const browser = await chromium.launch({ channel: 'chromium', args: GPU_ARGS });

const sizes = {
  390: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  1440: { viewport: { width: 1440, height: 900 } },
};

for (const [name, options] of Object.entries(sizes)) {
  const size = options.viewport;
  const context = await browser.newContext({
    ...options,
    ignoreHTTPSErrors: true,
    recordVideo: { dir: out, size },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const wait = (ms) => page.waitForTimeout(ms);
  const go = async (url) => {
    await page.goto(app.origin + url);
    await wait(1500);
  };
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
  const click = async (selector, ms = 1500) => {
    await page.locator(selector).first().click();
    await page.waitForLoadState('load');
    await wait(ms);
  };
  const person = { nimi: 'Mari Maasikas', email: `mari.${name}@example.test` };

  // Home
  await go('/');
  await wait(2500);
  await read(10);

  // list: search, then a filter, then the second page
  await go('/ekspeditsioonid/');
  await page.locator('#f-otsing').pressSequentially('süvik', { delay: 120 });
  await wait(600);
  await page.keyboard.press('Enter');
  await page.waitForURL(/q=/);
  await wait(2000);
  await page.locator('#f-otsing').fill('');
  await page.locator('#f-otsing').press('Enter');
  await page.waitForURL((url) => !url.searchParams.get('q'));
  await wait(1200);
  if (name === '390') await click('[data-filters-toggle]', 800);
  await page.locator('#f-asukoht').selectOption('atlandi-ookean');
  await page.waitForURL(/asukoht=/);
  await wait(2000);
  await read(10);
  await click('.exp-row__title a', 2500);

  // detail
  await click('[data-carousel-next]');
  await read(12);

  // a real registration
  await go('/registreerimine/?ekspeditsioon=porcupine-suvatasandik');
  await page.locator('#r-nimi').pressSequentially(person.nimi, { delay: 50 });
  await page.locator('#r-email').pressSequentially(person.email, { delay: 50 });
  await click('label:has(input[value="algaja"])', 400);
  await page.locator('#r-vanus').check();
  await page.locator('#r-nousolek').check();
  await wait(600);
  await click('#registreerimisvorm [type="submit"]', 4000);

  // the record in the admin
  await go('/admin/login');
  await page.locator('#email').fill(ADMIN.email);
  await page.locator('#password').fill(ADMIN.password);
  await click('form button[type="submit"]');
  await click('a[href="/admin/registrations"]', 4000);
  const rows = app.rows('SELECT participants FROM registrations WHERE email = ?', person.email).length;
  const listed = await page.getByText(person.email).count();

  const video = page.video();
  await context.close();
  const file = path.join(out, `m4-walkthrough-${name}.webm`);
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
    const sheet = document.createElement('canvas');
    const w = 200;
    const h = Math.round((w * v.videoHeight) / v.videoWidth);
    sheet.width = w * 8;
    sheet.height = h * 4;
    const s = sheet.getContext('2d');
    for (let i = 1; i <= 32; i++) {
      v.currentTime = (duration * i) / 33;
      await once('seeked');
      s.drawImage(v, ((i - 1) % 8) * w, Math.floor((i - 1) / 8) * h, w, h);
      g.drawImage(v, 0, 0, 160, 100);
      const d = g.getImageData(0, 0, 160, 100).data;
      let sum = 0;
      for (let k = 0; k < d.length; k += 4) sum += 0.21 * d[k] + 0.72 * d[k + 1] + 0.07 * d[k + 2];
      means.push(Math.round(sum / (d.length / 4)));
    }
    return { duration: Math.round(duration), means, sheet: sheet.toDataURL('image/jpeg', 0.85) };
  });
  await check.close();
  const { writeFileSync } = await import('node:fs');
  writeFileSync(path.join(out, `m4-frames-${name}.jpg`), Buffer.from(result.sheet.split(',')[1], 'base64'));
  if (new Set(result.means).size < 3 || Math.max(...result.means) < 16 || rows !== 1 || !listed) process.exitCode = 1;
  console.log(
    `${file}: ${result.duration} s, ${statSync(file).size} bytes, registration rows ${rows}, listed in admin ${listed}, brightness ${result.means}`,
  );
}
await browser.close();
await app.stop();
