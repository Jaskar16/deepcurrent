// Module 4's admin, a light pass on a phone and a desktop width: login, the three lists, add, edit with a picture,
// delete, log out. No page may be wider than the screen or have a serious axe problem.
import { test as base, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { M4_DIR, TARGET } from '../lib/env.mjs';
import { ADMIN, startM4 } from '../lib/m4.mjs';
import { scrollWidths, watch } from '../lib/site.mjs';

let app;
const test = base.extend({
  baseURL: async ({ browserName }, use) => use(app?.origin ?? `http://unused.invalid/${browserName}`),
});
test.skip(TARGET !== 'm4', 'module 4 only');
test.beforeAll(async () => {
  if (TARGET === 'm4') app = await startM4();
});
test.afterAll(async () => app?.stop());

async function sound(page, where) {
  await page.waitForLoadState('load');
  const w = await scrollWidths(page);
  expect.soft(w.scroll, `${where}: wider than the screen`).toBeLessThanOrEqual(w.client);
  expect.soft(w.inner, `${where}: layout viewport widened`).toBeLessThanOrEqual(page.viewportSize().width);
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serious = violations
    .filter((v) => ['serious', 'critical'].includes(v.impact))
    .map(
      (v) =>
        `${v.id}: ${v.nodes
          .slice(0, 3)
          .map((x) => x.target.join(' '))
          .join(' | ')}`,
    );
  expect.soft(serious, `${where}: axe`).toEqual([]);
}

const logIn = async (page, password = ADMIN.password) => {
  await page.goto('/admin/login');
  await page.locator('#email').fill(ADMIN.email);
  await page.locator('#password').fill(password);
  await page.locator('form button[type="submit"]').click();
};

for (const [width, height, touch] of [
  [390, 844, true],
  [1440, 900, false],
]) {
  test.describe(`${width}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

    test(`login, lists, add, edit with a picture, delete, log out at ${width}`, async ({ page }) => {
      test.setTimeout(150_000);
      const problems = watch(page);
      // wrong first, then nothing of the admin is reachable
      await logIn(page, 'vale-parool');
      await expect(page.getByRole('alert')).toContainText('Vale e-post või parool');
      await sound(page, 'login, wrong password');
      await page.goto('/admin/registrations');
      await expect(page).toHaveURL(/\/admin\/login$/);
      await logIn(page);
      await expect(page).toHaveURL(/\/admin$/);
      await expect(page.locator('tbody tr')).toHaveCount(app.row('SELECT COUNT(*) AS n FROM expeditions').n);
      await sound(page, 'dashboard');

      // one row in each list, as long as a visitor could make it
      app.run(
        `INSERT INTO contact_messages (name, email, topic, message, consent)
         VALUES (?, 'pikk.aadress.mis.ei-murdu@example-domeen.ee', 'uldine', ?, 1)`,
        'Maasikas-Mustikas'.repeat(5),
        'https://example.com/'.repeat(20),
      );
      app.run(
        `INSERT INTO registrations (expedition_id, participants, name, email, phone, experience, notes, adult, consent, total_eur)
         VALUES (1, 2, ?, 'pikk.aadress.mis.ei-murdu@example-domeen.ee', '+372 5555 1234', 'algaja', ?, 1, 1, 13800)`,
        'Maasikas-Mustikas'.repeat(5),
        'x'.repeat(300),
      );
      app.run(
        `INSERT INTO donations (amount_cents, frequency, name, email, message, consent)
         VALUES (6000, 'once', NULL, 'pikk.aadress.mis.ei-murdu@example-domeen.ee', ?, 1)`,
        'y'.repeat(300),
      );
      for (const [link, heading] of [
        ['Kontaktisõnumid', 'Kontaktisõnumid'],
        ['Registreerimised', 'Registreerimised'],
        ['Annetused', 'Annetused'],
      ]) {
        await page.goto('/admin');
        await page.getByRole('link', { name: link }).click();
        await expect(page.locator('h1')).toContainText(heading);
        await expect(page.getByText('pikk.aadress.mis.ei-murdu@example-domeen.ee').first()).toBeVisible();
        await sound(page, heading);
      }

      // add: empty first
      await page.goto('/admin');
      await page.getByRole('button', { name: '+ Lisa ekspeditsioon' }).click();
      await page.getByRole('button', { name: 'Salvesta ekspeditsioon' }).click();
      await expect(page.getByRole('alert').first()).toContainText('viga');
      await sound(page, 'new, with errors');
      const name = `Katse ekspeditsioon ${width}`;
      const values = {
        name,
        short_description: 'Lühike kirjeldus, vähemalt kakskümmend märki.',
        description: 'Pikem kirjeldus katse jaoks, vähemalt viiskümmend märki pikk, et see salvestuks.',
        location: 'Katsesüvik',
        region: 'Vaikne ookean',
        depth_m: '1200',
        price_eur: '1500',
        start_date: '2027-06-01',
        end_date: '2027-06-08',
        duration_days: '8',
        seats_total: '6',
        seats_free: '6',
      };
      for (const [field, value] of Object.entries(values)) await page.locator(`#f-${field}`).fill(value);
      await page.locator('#f-category').selectOption('Süvikud');
      await page.locator('input[name="published"]').check();
      await page.getByRole('button', { name: 'Salvesta ekspeditsioon' }).click();
      await expect(page).toHaveURL(/\/admin\/expeditions\/\d+\/edit/);
      const slug = `katse-ekspeditsioon-${width}`;
      expect(app.row('SELECT price_eur FROM expeditions WHERE slug = ?', slug).price_eur).toBe(1500);

      // edit: a picture and a new price
      const pictures = path.join(M4_DIR, 'public/images/expeditions');
      const picture = path.join(
        pictures,
        readdirSync(pictures).find((f) => f.endsWith('1600.webp')),
      );
      await page.locator('#image_1').setInputFiles(picture);
      await page.locator('#alt_1').fill('Katsepilt: süvamere põhi ja allveesõiduk');
      await page.getByRole('button', { name: 'Lae pildid üles' }).click();
      await expect(page.locator('.image-row img')).toHaveCount(1);
      await expect.poll(() => page.locator('.image-row img').evaluate((i) => i.naturalWidth)).toBeGreaterThan(0);
      await page.locator('#f-price_eur').fill('1700');
      await page.getByRole('button', { name: 'Salvesta muudatused' }).click();
      await expect(page.getByRole('status')).toContainText(/salvestatud/i);
      expect(app.row('SELECT price_eur FROM expeditions WHERE slug = ?', slug).price_eur).toBe(1700);
      await sound(page, 'edit with a picture');
      await page.goto(`/ekspeditsioonid/${slug}/`);
      await expect(page.locator('h1')).toHaveText(name);
      const shown = page.locator('main img').first();
      await expect.poll(() => shown.evaluate((i) => i.complete && i.naturalWidth)).toBeGreaterThan(0);
      await sound(page, 'public page of the new expedition');

      // delete
      await page.goto('/admin');
      await page.getByRole('link', { name: `Kustuta: ${name}` }).click();
      await sound(page, 'delete, confirm');
      await page.getByRole('button', { name: 'Jah, kustuta' }).click();
      await expect(page).toHaveURL(/\/admin$/);
      expect(app.row('SELECT COUNT(*) AS n FROM expeditions WHERE slug = ?', slug).n).toBe(0);
      expect((await page.request.get(`/ekspeditsioonid/${slug}/`)).status()).toBe(404);

      // an expedition with a booking can't be deleted, and says why
      await page.goto('/admin/expeditions/1/delete');
      await expect(page.getByRole('alert')).toContainText('ei saa kustutada');
      await sound(page, 'delete, blocked');

      await page.getByRole('button', { name: 'Logi välja' }).click();
      await expect(page).toHaveURL(/\/admin\/login$/);
      await page.goBack();
      await page.goto('/admin');
      await expect(page).toHaveURL(/\/admin\/login$/);
      // the 401 of the wrong password and the 422 of the empty form are expected
      expect(problems.filter((p) => !/\b(401|422)\b/.test(p))).toEqual([]);
    });
  });
}

test('the logo in the admin header is not squeezed on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await logIn(page);
  await expect(page).toHaveURL(/\/admin$/);
  const logo = page.locator('.admin-logo img');
  await expect.poll(() => logo.evaluate((i) => i.complete && i.naturalWidth)).toBeGreaterThan(0);
  const stretch = await logo.evaluate((i) => {
    const box = i.getBoundingClientRect();
    return box.width / box.height / (Number(i.getAttribute('width')) / Number(i.getAttribute('height')));
  });
  expect(stretch, 'shown width to height, against the file (1 = as drawn)').toBeGreaterThan(0.95);
});
