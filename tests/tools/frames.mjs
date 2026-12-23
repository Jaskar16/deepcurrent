// Q16: frame times of a full scroll of Home at 390 (DPR 3, touch) and 1440, processor slowed 4x (Chromium).
import { chromium } from '@playwright/test';
import { BASE_URL, OWN_SERVER } from '../lib/env.mjs';
import { serve } from '../lib/server.mjs';
import { GPU_ARGS } from '../lib/gpu.mjs';

const server = OWN_SERVER ? await serve() : null;
const browser = await chromium.launch({ channel: 'chromium', args: GPU_ARGS });
const sizes = {
  390: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  1440: { viewport: { width: 1440, height: 900 } },
};
let failed = false;
for (const [name, options] of Object.entries(sizes)) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.goto(`${BASE_URL}/`);
  await page.waitForTimeout(5000);
  const result = await page.evaluate(
    () =>
      new Promise((done) => {
        const gl = document.createElement('canvas').getContext('webgl2');
        const info = gl?.getExtension('WEBGL_debug_renderer_info');
        const renderer = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'none';
        const times = [];
        let last = performance.now();
        const step = (now) => {
          times.push(now - last);
          last = now;
          const before = scrollY;
          window.scrollBy({ top: 14, behavior: 'instant' });
          if (scrollY !== before) requestAnimationFrame(step);
          else
            done({
              renderer,
              frames: times.length,
              over33: times.filter((t) => t > 33.4).length,
              worst: Math.round(Math.max(...times)),
              median: Math.round([...times].sort((a, b) => a - b)[times.length >> 1] * 10) / 10,
              hero: window.__hero?.state,
              sea: window.__sea?.state,
            });
        };
        requestAnimationFrame(step);
      }),
  );
  const share = (result.over33 / result.frames) * 100;
  failed ||= share > 2;
  console.log(`${name}: ${share.toFixed(2)} % over 33 ms`, JSON.stringify(result));
  await context.close();
}
await browser.close();
server?.close();
process.exitCode = failed ? 1 : 0;
