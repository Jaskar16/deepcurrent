// Q4 every internal link and anchor resolves, every external link is well formed.
import { test, expect } from '@playwright/test';
import { PAGES, MISSING } from '../lib/site.mjs';

test('Q4 all links on all pages', async ({ page, request }) => {
  const links = new Map();
  const ids = new Map();
  for (const url of PAGES) {
    await page.goto(url);
    const data = await page.evaluate(() => ({
      hrefs: [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')),
      ids: [...document.querySelectorAll('[id]')].map((e) => e.id),
    }));
    ids.set(url, data.ids);
    for (const href of data.hrefs) links.set(href.startsWith('#') && href !== '#' ? url + href : href, url);
  }
  const bad = [];
  let placeholders = 0;
  for (const [href, from] of links) {
    if (href === '#') {
      placeholders += 1; // the made-up social accounts
      continue;
    }
    if (/^(mailto|tel):/.test(href)) {
      if (!/^(mailto:[^\s@]+@[^\s@]+\.[a-z]+|tel:\+\d{7,15})$/.test(href)) bad.push(`${href} (on ${from})`);
      continue;
    }
    if (/^https?:/.test(href)) {
      if (!/^https:\/\/[^\s]+\.[^\s]+/.test(href)) bad.push(`${href} (on ${from})`);
      continue;
    }
    const target = new URL(href, 'http://site.test');
    if (target.pathname !== MISSING) {
      const res = await request.get(target.pathname + target.search);
      if (res.status() !== 200) bad.push(`${href} -> ${res.status()} (on ${from})`);
    }
    if (target.hash) {
      const known = ids.get(target.pathname);
      if (!known?.includes(target.hash.slice(1))) bad.push(`${href}: no such anchor (on ${from})`);
    }
  }
  test.info().annotations.push({ type: 'links', description: `${links.size} links, ${placeholders} "#" links` });
  expect(links.size).toBeGreaterThan(20);
  expect(bad).toEqual([]);
});
