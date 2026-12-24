// Shared facts about the site and helpers used by every spec.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { SITE_DIR, TARGET } from './env.mjs';

export const expeditions = JSON.parse(readFileSync(path.join(SITE_DIR, 'src/data/expeditions.json'), 'utf8'));
export const DETAIL_PATHS = expeditions.map((e) => `/ekspeditsioonid/${e.slug}/`);
export const MISSING = '/seda-lehte-ei-ole';
export const PAGES = [
  '/',
  '/ekspeditsioonid/',
  ...DETAIL_PATHS,
  '/kontakt/',
  '/registreerimine/',
  MISSING,
  // module 4 only: the admin's login, the list's second page and a search result
  ...(TARGET === 'm4' ? ['/admin/login', '/ekspeditsioonid/?lk=2', '/ekspeditsioonid/?q=s%C3%BCvik'] : []),
];

/** Rows on the first page of the list: module 4's server shows four at a time. */
export const LIST_ROWS = TARGET === 'm4' ? 4 : expeditions.length;

/** Console errors, page errors, failed requests and bad responses of a page. */
export function watch(page, { allow404 = false } = {}) {
  const problems = [];
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    if (allow404 && /status of 404/.test(m.text())) return;
    problems.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => {
    const why = r.failure()?.errorText || '';
    if (/ABORTED|cancelled|NS_BINDING_ABORTED/i.test(why)) return; // lazy images dropped by a navigation
    problems.push(`requestfailed: ${r.url()} ${why}`);
  });
  page.on('response', (r) => {
    if (r.status() >= 400 && !(allow404 && r.request().isNavigationRequest()))
      problems.push(`http ${r.status()}: ${r.url()}`);
  });
  return problems;
}

export const frames = (page, n = 2) =>
  page.evaluate(
    (count) =>
      new Promise((done) => {
        let i = 0;
        const step = () => (++i >= count ? done() : requestAnimationFrame(step));
        requestAnimationFrame(step);
      }),
    n,
  );

/** Scrolls down the whole page slowly and, unless back is false, returns to the top. */
export async function slowScroll(page, { back = true, pause = 90, part = 0.4 } = {}) {
  const view = page.viewportSize().height;
  const height = () => page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < (await height()); y += Math.round(view * part)) {
    await page.evaluate((to) => window.scrollTo({ top: to, behavior: 'instant' }), y);
    await page.waitForTimeout(pause);
  }
  await page.evaluate(() => window.scrollTo({ top: 1e7, behavior: 'instant' }));
  await page.waitForTimeout(pause);
  if (back) await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
}

export const scrollWidths = (page) =>
  page.evaluate(() => ({
    inner: window.innerWidth,
    client: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
  }));
