// Module 4's list: the server searches, filters, sorts and pages; the address, the rows and the form have to agree.
import { test, expect } from '@playwright/test';
import { TARGET } from '../lib/env.mjs';
import { expeditions, watch } from '../lib/site.mjs';

test.skip(TARGET !== 'm4', 'module 4 only: the list is answered by the server');

const PAGE_SIZE = 4;
const fold = (t) =>
  t
    .toLocaleLowerCase('et')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
const slug = (t) =>
  fold(t)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const DEPTH = { 'kuni-1000': (m) => m <= 1000, '1000-4000': (m) => m > 1000 && m <= 4000, 'ule-4000': (m) => m > 4000 };
const DAYS = { 'kuni-10': (d) => d <= 10, '11-14': (d) => d >= 11 && d <= 14, '15-ja-rohkem': (d) => d >= 15 };
const SORTS = {
  kuupaev: (a, b) => a.algus.localeCompare(b.algus),
  'hind-odavam': (a, b) => a.hind_eur - b.hind_eur,
  'hind-kallim': (a, b) => b.hind_eur - a.hind_eur,
  sugavus: (a, b) => b.sugavus_m - a.sugavus_m,
  kestus: (a, b) => a.kestus_paeva - b.kestus_paeva,
};
const found = (s) =>
  [...expeditions]
    .sort(SORTS.kuupaev)
    .sort(SORTS[s.jarjesta || 'kuupaev'])
    .filter((e) => !s.kategooria || slug(e.kategooria) === s.kategooria)
    .filter((e) => !s.asukoht || slug(e.ookean) === s.asukoht)
    .filter((e) => !s.sugavus || DEPTH[s.sugavus](e.sugavus_m))
    .filter((e) => !s.kestus || DAYS[s.kestus](e.kestus_paeva))
    .filter(
      (e) =>
        !s.q ||
        [e.nimi, e.luhikirjeldus, e.asukoht, e.ookean, e.kategooria].some((t) =>
          fold(t.replace(/\u00a0/g, ' ')).includes(fold(s.q)),
        ),
    )
    .map((e) => e.nimi);
const countText = (n) => (n === 1 ? 'Leitud 1 ekspeditsioon' : `Leitud ${n} ekspeditsiooni`);
const FIELDS = ['q', 'kategooria', 'asukoht', 'sugavus', 'kestus', 'jarjesta'];

// null while a new page is arriving, so a poll just asks again
const rows = (page) =>
  page
    .locator('.exp-row__title')
    .allInnerTexts()
    .then((list) => list.map((t) => t.trim()))
    .catch(() => null);
const formState = (page) =>
  page
    .evaluate((names) => {
      const form = document.querySelector('[data-m4-filters]');
      return Object.fromEntries(names.map((n) => [n, form.elements[n].value]));
    }, FIELDS)
    .catch(() => null);

/** Rows of this page, the count, the empty block and every field are what the state says, and so is the address. */
async function matches(page, state) {
  const all = found(state);
  const at = Math.min(state.lk || 1, Math.max(1, Math.ceil(all.length / PAGE_SIZE)));
  const want = all.slice((at - 1) * PAGE_SIZE, at * PAGE_SIZE);
  await expect.poll(() => rows(page)).toEqual(want);
  await expect(page.locator('[data-results-count]')).toHaveText(countText(all.length));
  await expect(page.locator('[data-empty]'))[all.length ? 'toBeHidden' : 'toBeVisible']();
  await expect(page.locator('[data-pager]')).toHaveCount(all.length > PAGE_SIZE ? 1 : 0);
  await expect
    .poll(() => formState(page), { message: 'the form shows what the address says' })
    .toEqual(Object.fromEntries(FIELDS.map((f) => [f, state[f] || (f === 'jarjesta' ? 'kuupaev' : '')])));
  const address = new URL(page.url()).searchParams;
  for (const f of FIELDS)
    expect(address.get(f) || (f === 'jarjesta' ? 'kuupaev' : ''), `address: ${f}`).toBe(
      state[f] || (f === 'jarjesta' ? 'kuupaev' : ''),
    );
}

async function openPanel(page, locator) {
  if (!(await locator.isVisible())) await page.locator('[data-filters-toggle]').click();
}
async function choose(page, key, value) {
  // the page's scripts have to be there, or the choice goes unheard
  await page.waitForLoadState('load');
  if (key === 'kategooria') {
    await page.locator(`label.chip:has(input[value="${value}"])`).click();
    return;
  }
  const select = page.locator(`#filtrid select[name="${key}"]`);
  if (key !== 'jarjesta') await openPanel(page, select);
  await select.selectOption(value);
}

test('every combination of filters and sorts, by address', async ({ page, request }) => {
  test.skip(
    page.viewportSize().width !== 1440 || test.info().project.use.browserName !== 'chromium',
    'no layout involved: once is enough',
  );
  test.setTimeout(240_000);
  const values = {
    kategooria: ['', ...new Set(expeditions.map((e) => slug(e.kategooria)))],
    asukoht: ['', ...new Set(expeditions.map((e) => slug(e.ookean)))],
    sugavus: ['', ...Object.keys(DEPTH)],
    kestus: ['', ...Object.keys(DAYS)],
    jarjesta: Object.keys(SORTS),
  };
  let states = [{}];
  for (const [key, list] of Object.entries(values))
    states = states.flatMap((s) => list.map((v) => ({ ...s, [key]: v })));
  const read = (html) => ({
    names: [...html.matchAll(/class="exp-row__title"[^>]*>\s*<a [^>]*>([^<]+)<\/a>/g)].map((m) =>
      m[1].replace(/&#x27;/g, "'").trim(),
    ),
    count: html.match(/data-results-count>([^<]+)</)?.[1],
  });
  const wrong = [];
  for (let i = 0; i < states.length; i += 8) {
    await Promise.all(
      states.slice(i, i + 8).map(async (state) => {
        const query = new URLSearchParams(Object.entries(state).filter(([, v]) => v));
        const all = found(state);
        const names = [];
        for (let lk = 1; lk <= Math.max(1, Math.ceil(all.length / PAGE_SIZE)); lk++) {
          query.set('lk', lk);
          const got = read(await (await request.get(`/ekspeditsioonid/?${query}`)).text());
          names.push(...got.names);
          if (got.count !== countText(all.length)) wrong.push({ query: `${query}`, count: got.count });
        }
        if (JSON.stringify(names) !== JSON.stringify(all)) wrong.push({ query: `${query}`, names, all });
      }),
    );
  }
  test.info().annotations.push({ type: 'combinations', description: String(states.length) });
  expect(states.length).toBeGreaterThan(1000);
  expect(wrong.slice(0, 3)).toEqual([]);
});

test('search, filter and sort by hand; empty result and both resets', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/ekspeditsioonid/');
  await matches(page, {});

  await choose(page, 'asukoht', 'atlandi-ookean');
  await matches(page, { asukoht: 'atlandi-ookean' });
  await expect(page.locator('[data-results-count]'), 'the count is announced after a change').toBeFocused();
  await choose(page, 'jarjesta', 'sugavus');
  await matches(page, { asukoht: 'atlandi-ookean', jarjesta: 'sugavus' });
  await choose(page, 'kategooria', 'suvikud');
  const none = { asukoht: 'atlandi-ookean', jarjesta: 'sugavus', kategooria: 'suvikud' };
  await matches(page, none);
  await expect(page.locator('.empty__title')).toBeVisible();
  // the link in the empty state clears everything
  await page.locator('[data-empty] a').click();
  await matches(page, {});

  // the next choice can only be made when the answer to this one has arrived
  for (const [key, value] of [
    ['sugavus', 'ule-4000'],
    ['kestus', '15-ja-rohkem'],
    ['jarjesta', 'hind-kallim'],
  ]) {
    await choose(page, key, value);
    await page.waitForURL((url) => url.searchParams.get(key) === value);
  }
  await matches(page, { sugavus: 'ule-4000', kestus: '15-ja-rohkem', jarjesta: 'hind-kallim' });
  const reset = page.locator('.filters__reset');
  await openPanel(page, reset);
  await reset.click();
  await matches(page, { jarjesta: 'hind-kallim' });

  // search: Enter and the button; accents and case do not matter
  const search = page.locator('#f-otsing');
  await search.fill('SUVIK');
  await search.press('Enter');
  await matches(page, { jarjesta: 'hind-kallim', q: 'SUVIK' });
  await search.fill('ookean');
  // phones also have the button, in the filter panel; wider screens search with Enter
  const toggle = page.locator('[data-filters-toggle]');
  if (await toggle.isVisible()) {
    await toggle.click();
    await page.locator('.filters__apply').click();
  } else await search.press('Enter');
  await matches(page, { jarjesta: 'hind-kallim', q: 'ookean' });
  await search.fill('zzzz');
  await search.press('Enter');
  await matches(page, { jarjesta: 'hind-kallim', q: 'zzzz' });
  expect(problems).toEqual([]);
});

test('page links keep the filters, a change goes back to the first page', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/ekspeditsioonid/?jarjesta=sugavus');
  await matches(page, { jarjesta: 'sugavus' });
  const pager = page.locator('[data-pager]');
  await expect(pager.locator('[aria-current="page"]')).toHaveText('1');
  await pager.getByRole('link', { name: 'Järgmine' }).click();
  await matches(page, { jarjesta: 'sugavus', lk: 2 });
  await expect(pager.locator('[aria-current="page"]')).toHaveText('2');
  await pager.getByRole('link', { name: 'Eelmine' }).click();
  await matches(page, { jarjesta: 'sugavus' });
  await pager.getByRole('link', { name: 'Lehekülg 2' }).click();
  await matches(page, { jarjesta: 'sugavus', lk: 2 });
  await choose(page, 'jarjesta', 'hind-odavam');
  await matches(page, { jarjesta: 'hind-odavam' });
  expect(new URL(page.url()).searchParams.get('lk')).toBeNull();
  expect(problems).toEqual([]);
});

test('Back and Forward bring the rows, the form and the address back together', async ({ page }) => {
  const problems = watch(page);
  const steps = [
    {},
    { asukoht: 'atlandi-ookean' },
    { asukoht: 'atlandi-ookean', jarjesta: 'sugavus' },
    { asukoht: 'atlandi-ookean', jarjesta: 'sugavus', sugavus: 'ule-4000' },
  ];
  await page.goto('/ekspeditsioonid/');
  await matches(page, steps[0]);
  await choose(page, 'asukoht', 'atlandi-ookean');
  await matches(page, steps[1]);
  await choose(page, 'jarjesta', 'sugavus');
  await matches(page, steps[2]);
  await choose(page, 'sugavus', 'ule-4000');
  await matches(page, steps[3]);
  for (const state of [steps[2], steps[1], steps[0]]) {
    await page.goBack();
    await matches(page, state);
  }
  for (const state of [steps[1], steps[2], steps[3]]) {
    await page.goForward();
    await matches(page, state);
  }
  // to a detail page and back again
  await page.locator('.exp-row__title a').first().click();
  await expect(page).toHaveURL(/\/ekspeditsioonid\/[a-z-]+\/$/);
  await page.goBack();
  await matches(page, steps[3]);
  // typed but not sent: after Back the box shows the address's search again
  await page.goto('/ekspeditsioonid/?q=vaikne');
  await page.locator('#f-otsing').fill('midagi muud');
  await page.locator('.exp-row__title a').first().click();
  await expect(page).toHaveURL(/\/ekspeditsioonid\/[a-z-]+\/$/);
  await page.goBack();
  await matches(page, { q: 'vaikne' });
  expect(problems).toEqual([]);
});

test('odd addresses never break the page', async ({ page }) => {
  const problems = watch(page);
  for (const [query, state] of [
    ['lk=999', { lk: 999 }],
    ['lk=0', {}],
    ['lk=abc', {}],
    ['asukoht=kuu&sugavus=x&jarjesta=x&kategooria=x', {}],
    ['q=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E', { q: '<img src=x onerror=alert(1)>' }],
    ['q=%25_', { q: '%_' }],
  ]) {
    const response = await page.goto(`/ekspeditsioonid/?${query}`);
    expect(response.status(), query).toBe(200);
    const all = found(state);
    const at = Math.min(state.lk || 1, Math.max(1, Math.ceil(all.length / PAGE_SIZE)));
    expect(await rows(page), query).toEqual(all.slice((at - 1) * PAGE_SIZE, at * PAGE_SIZE));
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
  }
  expect(problems).toEqual([]);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('the filter form is sent as it is and the server answers', async ({ page }) => {
    await page.goto('/ekspeditsioonid/');
    await page.locator('#f-asukoht').selectOption('atlandi-ookean');
    await page.locator('#f-jarjesta').selectOption('sugavus');
    await page.locator('#f-otsing').fill('a');
    await page.locator('.filters__apply').click();
    await expect(page).toHaveURL(/asukoht=atlandi-ookean/);
    const want = found({ asukoht: 'atlandi-ookean', jarjesta: 'sugavus', q: 'a' });
    expect(await rows(page)).toEqual(want.slice(0, PAGE_SIZE));
    await expect(page.locator('#f-asukoht')).toHaveValue('atlandi-ookean');
    await expect(page.locator('#f-jarjesta')).toHaveValue('sugavus');
    await expect(page.locator('#f-otsing')).toHaveValue('a');
  });
});
