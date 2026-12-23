// Q7 contact, registration and donation: empty, each invalid field, valid, full expedition, total price.
import { test, expect } from '@playwright/test';
import { expeditions, watch } from '../lib/site.mjs';

const nbsp = (t) => t.replace(/\u00a0/g, ' ');
const thousands = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const submit = (form) => form.locator('[type="submit"]').click();
const choose = (page, name, value) => page.locator(`label:has(input[name="${name}"][value="${value}"])`).click();

async function errorsShown(page, form, fields) {
  const summary = form.locator('[data-form-summary]');
  await expect(summary).toBeVisible();
  await expect(summary).toBeFocused();
  await expect(summary.locator('li a')).toHaveCount(fields.length);
  for (const name of fields) {
    const control = form.locator(`[name="${name}"]`).first();
    await expect(control).toHaveAttribute('aria-invalid', 'true');
    const described = await control.getAttribute('aria-describedby');
    const texts = [];
    for (const id of described.split(' ')) {
      const el = page.locator(`[id="${id}"].form-field__error`);
      if (await el.count()) texts.push((await el.innerText()).trim());
    }
    expect(texts.join(''), `${name}: message connected to the field`).not.toBe('');
  }
}

async function succeeded(form, text) {
  const success = form.locator('xpath=..').locator('[data-form-success]');
  await expect(success).toBeVisible();
  await expect(success).toBeFocused();
  await expect(success).toContainText(text);
  await expect(success).toBeInViewport();
  await expect(form).toBeHidden();
}

function posts(page) {
  const list = [];
  page.on('request', (r) => r.method() !== 'GET' && list.push(r.url()));
  return list;
}

test('Q7 contact: empty, each invalid field, valid', async ({ page }) => {
  const problems = watch(page);
  const sent = posts(page);
  await page.goto('/kontakt/');
  const form = page.locator('#kontaktivorm');
  await submit(form);
  await errorsShown(page, form, ['nimi', 'email', 'teema', 'sonum', 'nousolek']);
  await form.locator('[data-form-summary] li a').nth(1).click();
  await expect(form.locator('#k-email')).toBeFocused();
  await form.locator('#k-nimi').fill('Mari Maasikas');
  await choose(page, 'teema', 'uldine');
  await form.locator('#k-nousolek').check();
  await form.locator('#k-sonum').fill('Tere, soovin lisainfot.');
  for (const bad of ['mari', 'mari@', 'mari@example', 'ma ri@example.com']) {
    await form.locator('#k-email').fill(bad);
    await submit(form);
    await errorsShown(page, form, ['email']);
  }
  await form.locator('#k-email').fill('mari@example.com');
  for (const bad of ['lühike', '   ']) {
    await form.locator('#k-sonum').fill(bad);
    await submit(form);
    await errorsShown(page, form, ['sonum']);
  }
  await form.locator('#k-sonum').fill('Tere, soovin lisainfot.');
  await form.locator('#k-nimi').fill('   ');
  await submit(form);
  await errorsShown(page, form, ['nimi']);
  await form.locator('#k-nimi').fill('Mari Maasikas');
  await submit(form);
  await succeeded(form, 'Aitäh, Mari Maasikas. Sõnum on kätte saadud');
  expect(sent).toEqual([]);
  expect(problems).toEqual([]);
});

test('Q7 contact: preselected topic and expedition from the address', async ({ page }) => {
  await page.goto(`/kontakt/?teema=ekspeditsioon&ekspeditsioon=${expeditions[1].slug}`);
  await expect(page.locator('[name="teema"][value="ekspeditsioon"]')).toBeChecked();
  await expect(page.locator('#k-ekspeditsioon')).toBeVisible();
  await expect(page.locator('#k-ekspeditsioon')).toHaveValue(expeditions[1].slug);
  await choose(page, 'teema', 'meedia');
  await expect(page.locator('#k-ekspeditsioon')).toBeHidden();
});

test('Q7 registration: empty, invalid fields, total price, valid', async ({ page }) => {
  const problems = watch(page);
  const sent = posts(page);
  const e = expeditions.find((x) => x.kohti_vabu === 2) || expeditions[0];
  await page.goto('/registreerimine/');
  const form = page.locator('#registreerimisvorm');
  await submit(form);
  await errorsShown(page, form, ['ekspeditsioon', 'nimi', 'email', 'kogemus', 'vanus', 'nousolek']);
  await form.locator('#r-ekspeditsioon').selectOption(e.slug);
  const total = async (n) => {
    const want = `${thousands(n * e.hind_eur)} €`;
    await expect.poll(async () => nbsp(await page.locator('[data-sum-total]').textContent())).toBe(want);
    expect(nbsp(await page.locator('[data-sum-inline]').textContent())).toBe(want);
  };
  await total(1);
  await form.locator('#r-osalejad').fill('2');
  await total(2);
  await expect(page.locator('[data-sum-count]')).toHaveText('2');
  await form.locator('#r-nimi').fill('Mari Maasikas');
  await form.locator('#r-email').fill('mari@example.com');
  await choose(page, 'kogemus', 'algaja');
  await form.locator('#r-vanus').check();
  await form.locator('#r-nousolek').check();
  for (const bad of ['0', '5', '1.5', '', String(e.kohti_vabu + 1)]) {
    await form.locator('#r-osalejad').fill(bad);
    await submit(form);
    await errorsShown(page, form, ['osalejad']);
  }
  await form.locator('#r-osalejad').fill('2');
  for (const bad of ['5551234', '+372', 'abc']) {
    await form.locator('#r-telefon').fill(bad);
    await submit(form);
    await errorsShown(page, form, ['telefon']);
  }
  await form.locator('#r-telefon').fill('+372 5555 1234');
  await submit(form);
  await succeeded(form, 'Registreerimine on vastu võetud');
  expect(sent).toEqual([]);
  expect(problems).toEqual([]);
});

test('Q7 registration: a full expedition cannot be booked', async ({ page }) => {
  const e = expeditions[0];
  // no expedition is full in the data, so this page is served with one of them full
  await page.route(/\/registreerimine\/(\?.*)?$/, async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(
      new RegExp(`(<option value="${e.slug}"[^>]*data-seats=")\\d+"`),
      '$10" disabled',
    );
    await route.fulfill({ response, body });
  });
  await page.goto(`/registreerimine/?ekspeditsioon=${e.slug}`);
  await expect(page.locator(`#r-ekspeditsioon option[value="${e.slug}"]`)).toBeDisabled();
  await expect(page.locator('#r-ekspeditsioon')).toHaveValue('');
  await expect(page.locator('#r-ekspeditsioon-viga')).toContainText('enam vabu kohti pole');
});

test('Q7 donation: empty, invalid amounts, valid one-off and monthly', async ({ page }) => {
  const problems = watch(page);
  const sent = posts(page);
  await page.goto('/registreerimine/');
  const form = page.locator('#annetusvorm');
  const button = form.locator('[data-donate-button]');
  await submit(form);
  await errorsShown(page, form, ['summa', 'sagedus', 'email', 'nousolek']);
  await choose(page, 'sagedus', 'igakuine');
  await form.locator('#a-email').fill('mari@example.com');
  await form.locator('#a-nousolek').check();
  await choose(page, 'summa', 'muu');
  const other = form.locator('#a-muu');
  await expect(other).toBeFocused();
  for (const [bad, text] of [
    ['', 'Vali summa'],
    ['abc', 'numbritega'],
    ['4', 'Väikseim'],
    ['10001', 'Suurim'],
    ['-5', 'numbritega'],
  ]) {
    await other.fill(bad);
    await submit(form);
    await errorsShown(page, form, ['muu_summa']);
    await expect(form.locator('#a-muu-viga')).toContainText(text);
  }
  await other.fill('12,50');
  await expect.poll(async () => nbsp(await button.innerText())).toBe('Anneta 12,50 € kuus');
  await choose(page, 'summa', '60');
  await expect(other).toBeHidden();
  await expect.poll(async () => nbsp(await button.innerText())).toBe('Anneta 60 € kuus');
  await submit(form);
  await succeeded(form, 'igakuine');
  await page.reload();
  await choose(page, 'summa', '25');
  await choose(page, 'sagedus', 'uhekordne');
  await form.locator('#a-email').fill('mari@example.com');
  await form.locator('#a-nousolek').check();
  await submit(form);
  await succeeded(form, 'raha ei liikunud');
  expect(sent).toEqual([]);
  expect(problems).toEqual([]);
});
