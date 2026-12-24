// List: every filter and sort, combined, empty state, reset, URL state, Back, fast changes.
import { test, expect } from '@playwright/test';
import { TARGET } from '../lib/env.mjs';
import { expeditions, watch } from '../lib/site.mjs';

test.skip(TARGET !== 'm3', 'module 3 only: module 4 filters on the server (m4-list.spec.js)');

const slug = (t) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const depth = { 'kuni-1000': (m) => m <= 1000, '1000-4000': (m) => m > 1000 && m <= 4000, 'ule-4000': (m) => m > 4000 };
const days = { 'kuni-10': (d) => d <= 10, '11-14': (d) => d >= 11 && d <= 14, '15-ja-rohkem': (d) => d >= 15 };
const sorts = {
  kuupaev: (a, b) => a.algus.localeCompare(b.algus),
  'hind-odavam': (a, b) => a.hind_eur - b.hind_eur,
  'hind-kallim': (a, b) => b.hind_eur - a.hind_eur,
  sugavus: (a, b) => b.sugavus_m - a.sugavus_m,
  kestus: (a, b) => a.kestus_paeva - b.kestus_paeva,
};
const expected = (s) =>
  [...expeditions]
    .sort(sorts.kuupaev)
    .sort(sorts[s.jarjesta || 'kuupaev'])
    .filter((e) => !s.kategooria || slug(e.kategooria) === s.kategooria)
    .filter((e) => !s.asukoht || slug(e.ookean) === s.asukoht)
    .filter((e) => !s.sugavus || depth[s.sugavus](e.sugavus_m))
    .filter((e) => !s.kestus || days[s.kestus](e.kestus_paeva))
    .map((e) => e.nimi);

const rows = (page) => page.locator('.exp-row:visible .exp-row__title').allInnerTexts();
const countText = (n) => (n === 1 ? 'Leitud 1 ekspeditsioon' : `Leitud ${n} ekspeditsiooni`);

async function choose(page, key, value) {
  if (key === 'kategooria') {
    await page.locator(`label.chip:has(input[value="${value}"])`).click();
    return;
  }
  const select = page.locator(`#filtrid select[name="${key}"]`);
  if (!(await select.isVisible())) await page.locator('[data-filters-toggle]').click();
  await select.selectOption(value);
}

async function matches(page, state) {
  const want = expected(state);
  await expect.poll(() => rows(page)).toEqual(want);
  await expect(page.locator('[data-results-count]')).toHaveText(countText(want.length));
  await expect(page.locator('[data-empty]'))[want.length ? 'toBeHidden' : 'toBeVisible']();
}

test('every combination of filters and sorts shows the right rows', async ({ page }) => {
  await page.goto('/ekspeditsioonid/');
  const all = await page.evaluate(() => {
    const form = document.querySelector('[data-filters]');
    const values = (name) => [...form.elements[name].options].map((o) => o.value);
    const kinds = [...form.querySelectorAll('[name="kategooria"]')].map((r) => r.value);
    const out = [];
    for (const kategooria of kinds)
      for (const asukoht of values('asukoht'))
        for (const sugavus of values('sugavus'))
          for (const kestus of values('kestus'))
            for (const jarjesta of values('jarjesta')) {
              form.querySelector(`[name="kategooria"][value="${kategooria}"]`).checked = true;
              form.elements.asukoht.value = asukoht;
              form.elements.sugavus.value = sugavus;
              form.elements.kestus.value = kestus;
              form.elements.jarjesta.value = jarjesta;
              form.dispatchEvent(new Event('change', { bubbles: true }));
              out.push({
                state: { kategooria, asukoht, sugavus, kestus, jarjesta },
                names: [...document.querySelectorAll('.exp-row')]
                  .filter((li) => !li.hidden)
                  .map((li) => li.querySelector('.exp-row__title').textContent.trim()),
                count: document.querySelector('[data-results-count]').textContent,
                empty: !document.querySelector('[data-empty]').hidden,
              });
            }
    return out;
  });
  const wrong = all.filter((r) => {
    const want = expected(r.state);
    return (
      JSON.stringify(want) !== JSON.stringify(r.names) || r.count !== countText(want.length) || r.empty !== !want.length
    );
  });
  test.info().annotations.push({ type: 'combinations', description: String(all.length) });
  expect(all.length).toBeGreaterThan(1000);
  expect(wrong.slice(0, 3)).toEqual([]);
});

test('by hand: filter, sort, URL, reload, Back, empty state, reset', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/ekspeditsioonid/');
  const atlantic = slug('Atlandi ookean');
  const trenches = slug('Süvikud');
  await choose(page, 'asukoht', atlantic);
  await matches(page, { asukoht: atlantic });
  await expect(page).toHaveURL(/asukoht=atlandi-ookean/);
  await choose(page, 'jarjesta', 'sugavus');
  const state = { asukoht: atlantic, jarjesta: 'sugavus' };
  await matches(page, state);
  await page.reload();
  await matches(page, state);
  await choose(page, 'kategooria', trenches);
  await matches(page, { ...state, kategooria: trenches });
  await expect(page.locator('.empty__title')).toBeVisible();
  await page.goBack();
  await matches(page, state);
  await page.goForward();
  await matches(page, { ...state, kategooria: trenches });
  await page.locator('[data-filters-clear]').click();
  await matches(page, { jarjesta: 'sugavus' });
  await choose(page, 'kestus', 'kuni-10');
  await matches(page, { kestus: 'kuni-10', jarjesta: 'sugavus' });
  const reset = page.locator('.filters__reset');
  if (!(await reset.isVisible())) await page.locator('[data-filters-toggle]').click();
  await reset.click();
  await matches(page, { jarjesta: 'sugavus' });
  expect(problems).toEqual([]);
});

test('ten fast changes leave no row stuck or overlapping', async ({ page }) => {
  await page.goto('/ekspeditsioonid/');
  await page.locator('.exp-row').first().scrollIntoViewIfNeeded();
  await page.evaluate(async () => {
    const form = document.querySelector('[data-filters]');
    const steps = [
      ['jarjesta', 'sugavus'],
      ['jarjesta', 'hind-odavam'],
      ['asukoht', 'vaikne-ookean'],
      ['jarjesta', 'kestus'],
      ['asukoht', ''],
      ['jarjesta', 'hind-kallim'],
      ['asukoht', 'atlandi-ookean'],
      ['jarjesta', 'kuupaev'],
      ['asukoht', ''],
      ['jarjesta', 'sugavus'],
    ];
    for (const [name, value] of steps) {
      form.elements[name].value = value;
      form.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 60));
    }
  });
  await page.waitForTimeout(900);
  await matches(page, { jarjesta: 'sugavus' });
  const layout = await page.evaluate(() => {
    const items = [...document.querySelectorAll('.exp-row')].filter((li) => !li.hidden);
    const boxes = items.map((li) => li.getBoundingClientRect());
    return {
      overlap: boxes.filter((b, i) => i && b.top < boxes[i - 1].bottom - 1).length,
      moved: items.filter((li) => !['none', 'matrix(1, 0, 0, 1, 0, 0)'].includes(getComputedStyle(li).transform))
        .length,
      faded: items.filter((li) => getComputedStyle(li).opacity !== '1').length,
      running: items.flatMap((li) => li.getAnimations()).length,
    };
  });
  expect(layout).toEqual({ overlap: 0, moved: 0, faded: 0, running: 0 });
});
