import { defineConfig } from '@playwright/test';
import { BASE_URL, OWN_SERVER } from './lib/env.mjs';
import { GPU_ARGS } from './lib/gpu.mjs';

const phone = (width, height) => ({
  viewport: { width, height },
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 2,
});
const CELLS = {
  p375: phone(375, 667),
  t768: { viewport: { width: 768, height: 1024 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
  d1440: { viewport: { width: 1440, height: 900 } },
  // phones with Safari's toolbars showing (375x548 is an estimate for the SE)
  s548: phone(375, 548),
  s629: phone(375, 629),
  s664: phone(390, 664),
  s659: phone(393, 659),
  s746: phone(428, 746),
  s739: phone(430, 739),
};
const FUNCTIONAL = ['p375', 't768', 'd1440'];
const PHONES = ['p375', 's548', 's629', 's664', 's659', 's746', 's739'];
const FUNCTIONAL_SPECS = /(links|controls|filters|forms|nojs|keyboard|motion|quality|regressions)\.spec\.js/;

const projects = [];
for (const browserName of ['chromium', 'webkit', 'firefox']) {
  for (const [cell, use] of Object.entries(CELLS)) {
    if (browserName === 'firefox' && cell !== 'd1440') continue;
    const testMatch = [/smoke\.spec\.js/];
    if (PHONES.includes(cell)) testMatch.push(/first-screen\.spec\.js/);
    if (FUNCTIONAL.includes(cell)) testMatch.push(FUNCTIONAL_SPECS);
    if (browserName === 'chromium' && cell === 'd1440') testMatch.push(/static\.spec\.js/);
    const launch = browserName === 'chromium' ? { launchOptions: { args: GPU_ARGS } } : {};
    projects.push({ name: `${browserName}-${cell}`, testMatch, use: { browserName, ...launch, ...use } });
  }
}

export default defineConfig({
  testDir: './specs',
  outputDir: './results/artifacts',
  timeout: 90_000,
  expect: { timeout: 7_000 },
  retries: 0,
  forbidOnly: true,
  fullyParallel: true,
  workers: Number(process.env.WORKERS || 2),
  reporter: [['list'], ['json', { outputFile: './results/report.json' }]],
  use: { baseURL: BASE_URL, screenshot: 'only-on-failure' },
  webServer: OWN_SERVER ? { command: 'node lib/server.mjs', url: BASE_URL, reuseExistingServer: false } : undefined,
  projects,
});
