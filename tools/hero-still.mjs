// Renders the still pictures of the dot effects from the real page code:
//   node tools/hero-still.mjs <url of a running preview> <folder that has playwright + sharp installed> [sub|seahorse|donate] [out folder]
// sub (default): the hero, one transparent frame (?freeze&bare = submarine + sonar, no snow) at time 0, cropped to the
// picture's box. seahorse (M3-E): the dot seahorse of the donate block and the 404, one frame at time 0 (404 page,
// ?freeze&bare), the canvas sized to the picture's frame. donate (M3-G6): the same for the donate block's phone picture,
// whose body is brighter (Home, ?freeze&bare).
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const [url, tools, mode = 'sub', outDir] = process.argv.slice(2);
const require = createRequire(path.join(path.resolve(tools), 'x.js'));
const { chromium } = require('playwright');
const sharp = require('sharp');
const out = outDir ? `${path.resolve(outDir)}/` : fileURLToPath(new URL('../public/images/', import.meta.url));
const BOX = { w: 3.2, h: 1.9 }; // same numbers as in src/js/hero-dots.js
const SEA_FRAME = { w: 0.8, h: 1.12 }; // same numbers as in src/js/dot-seahorse.js

const jobs = [
  // name, viewport, [file width, pixel ratio]: each size is drawn at the width and ratio it is shown at, never resized
  [
    '12-hero-sub',
    1920,
    1080,
    [
      [800, 1],
      [1200, 1.5],
      [1800, 2],
    ],
  ],
  [
    '12-hero-sub-phone',
    700,
    1300,
    [
      [480, 1],
      [960, 2],
    ],
  ],
];
const browser = await chromium.launch();
if (mode === 'seahorse' || mode === 'donate') {
  const donate = mode === 'donate';
  // name, viewport (decides the dot count: phone or wide), [file width, pixel ratio]
  for (const [name, width, height, sizes] of donate
    ? [
        [
          '13-dot-seahorse-donate-phone',
          390,
          844,
          [
            [180, 2],
            [270, 3],
          ],
        ],
      ]
    : [
        [
          '13-dot-seahorse',
          1440,
          900,
          [
            [320, 1],
            [640, 2],
          ],
        ],
        [
          '13-dot-seahorse-phone',
          390,
          844,
          [
            [180, 2],
            [270, 3],
          ],
        ],
      ])
    for (const [w, ratio] of sizes) {
      const cw = w / ratio;
      const ch = Math.round(cw * (SEA_FRAME.h / SEA_FRAME.w));
      const page = await (
        await browser.newContext({ viewport: { width, height }, deviceScaleFactor: ratio })
      ).newPage();
      await page.goto(`${url}/${donate ? '' : '404.html'}?freeze&bare`, { waitUntil: 'load' });
      await page.addStyleTag({
        content: `.dots__stage{position:fixed!important;inset:20px auto auto 20px!important;width:${cw}px!important;height:${ch}px!important;z-index:9}.dots__still{display:none!important}`,
      });
      if (donate) await page.evaluate(() => document.querySelector('.donate').scrollIntoView()); // it starts when its block is near
      await page.waitForFunction(() => window.__sea && window.__sea.state === 'frozen', null, { timeout: 60000 });
      const png = await page.evaluate(() => {
        window.__sea.freezeAt(0);
        return document.querySelector('.dots__canvas').toDataURL('image/png').split(',')[1];
      });
      const img = () => sharp(Buffer.from(png, 'base64')).resize(w, Math.round(ch * ratio), { fit: 'fill' });
      const a = await img().avif({ quality: 50, effort: 6 }).toFile(`${out}${name}-${w}.avif`);
      const b = await img().webp({ quality: 66, alphaQuality: 80, effort: 6 }).toFile(`${out}${name}-${w}.webp`);
      console.log(
        name,
        `${w}x${Math.round(ch * ratio)}`,
        `avif ${Math.round(a.size / 1024)} kB, webp ${Math.round(b.size / 1024)} kB`,
      );
    }
  await browser.close();
  process.exit(0);
}
for (const [name, width, height, sizes] of jobs)
  for (const [w, ratio] of sizes) {
    const h = Math.round((w * BOX.h) / BOX.w);
    const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: ratio })).newPage();
    await page.goto(`${url}/?freeze&bare&shape=0`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__hero && window.__hero.state === 'frozen', null, { timeout: 60000 });
    // the whole picture inside the canvas, no text block that would dim the dots, no gauge that would end the sonar
    await page.addStyleTag({
      content: `.hero__still{position:absolute!important;inset:80px auto auto 40px!important;width:${w / ratio}px;height:${(w / ratio) * (BOX.h / BOX.w)}px;min-height:0!important}.hero__still img{width:100%!important;object-position:50% 50%!important}.hero__content{position:absolute!important;left:-3000px}.gauge{display:none!important}`,
    });
    const png = await page.evaluate(() => {
      window.__hero.freezeAt(0, 0);
      return document.querySelector('.hero__canvas').toDataURL('image/png').split(',')[1];
    });
    const img = () =>
      sharp(Buffer.from(png, 'base64')).extract({
        left: Math.round(40 * ratio),
        top: Math.round(80 * ratio),
        width: w,
        height: h,
      });
    const a = await img().avif({ quality: 50, effort: 6 }).toFile(`${out}${name}-${w}.avif`);
    const b = await img().webp({ quality: 66, alphaQuality: 80, effort: 6 }).toFile(`${out}${name}-${w}.webp`);
    console.log(name, `${w}x${h}`, `avif ${Math.round(a.size / 1024)} kB, webp ${Math.round(b.size / 1024)} kB`);
  }
await browser.close();
