// Module 4's forms against the real server. Every outcome is checked in the database and the outbox: the right row,
// seats and mails, and never a thank-you without a row. Each way the page can arrive is covered: with JavaScript,
// without it, and with either of the two scripts missing.
import { test as base, expect } from '@playwright/test';
import { TARGET } from '../lib/env.mjs';
import { startM4 } from '../lib/m4.mjs';
import { watch } from '../lib/site.mjs';

let app;
const test = base.extend({
  baseURL: async ({ browserName }, use) => use(app?.origin ?? `http://unused.invalid/${browserName}`),
});
test.skip(TARGET !== 'm4', 'module 4 only: the forms are answered by the server');
test.beforeAll(async () => {
  if (TARGET === 'm4') app = await startM4();
});
test.afterAll(async () => app?.stop());

// every test starts with the same free places, so their order does not matter
test.beforeEach(() => app && setSeats(9));

let n = 0;
const person = () => {
  n += 1;
  return { nimi: `Mari Test ${Date.now() % 100000}-${n}`, email: `mari.${Date.now()}.${n}@example.test` };
};
const SLUG = 'porcupine-suvatasandik';
const seats = (slug = SLUG) => app.row('SELECT seats_free FROM expeditions WHERE slug = ?', slug).seats_free;
const price = (slug = SLUG) => app.row('SELECT price_eur FROM expeditions WHERE slug = ?', slug).price_eur;
const setSeats = (value, slug = SLUG) => app.run('UPDATE expeditions SET seats_free = ? WHERE slug = ?', value, slug);
const rowsFor = (table, email) => app.rows(`SELECT * FROM ${table} WHERE email = ?`, email);
const mailsTo = (email) => app.mails().filter((m) => new RegExp(`^To:.*${email.replace(/\./g, '\\.')}`, 'im').test(m));
const mailsAbout = (email) => app.mails().filter((m) => m.includes(email));
const spaces = (t) => t.replace(/\u00a0/g, ' ');

const MODES = ['JavaScript', 'no JavaScript', 'main script blocked', 'module 4 script blocked'];
async function prepare(page, mode) {
  if (mode === 'main script blocked') await page.route(/\/assets\/main-[^/]*\.js$/, (r) => r.abort());
  if (mode === 'module 4 script blocked') await page.route(/\/js\/m4\.js$/, (r) => r.abort());
}
const scripted = (mode) => mode === 'JavaScript';

const FORMS = {
  contact: {
    url: '/kontakt/',
    id: '#kontaktivorm',
    table: 'contact_messages',
    fill: async (page, p) => {
      await page.locator('#k-nimi').fill(p.nimi);
      await page.locator('#k-email').fill(p.email);
      await page.locator('label:has(input[name="teema"][value="uldine"])').click();
      await page.locator('#k-sonum').fill('Tere, soovin lisainfot ekspeditsiooni kohta.');
      await page.locator('#k-nousolek').check();
    },
    thanks: 'Sõnum on kätte saadud',
    empty: ['k-nimi', 'k-email', 'k-teema', 'k-sonum', 'k-nousolek'],
    invalid: [
      ['#k-email', 'mari@', 'k-email'],
      ['#k-email', 'mari@example', 'k-email'],
      ['#k-sonum', 'lühike', 'k-sonum'],
      ['#k-nimi', '   ', 'k-nimi'],
    ],
  },
  register: {
    url: '/registreerimine/',
    id: '#registreerimisvorm',
    table: 'registrations',
    fill: async (page, p) => {
      await page.locator('#r-ekspeditsioon').selectOption(SLUG);
      await page.locator('#r-osalejad').fill('2');
      await page.locator('#r-nimi').fill(p.nimi);
      await page.locator('#r-email').fill(p.email);
      await page.locator('label:has(input[value="algaja"])').click();
      await page.locator('#r-vanus').check();
      await page.locator('#r-nousolek').check();
    },
    thanks: 'Registreerimine on vastu võetud',
    empty: ['r-ekspeditsioon', 'r-nimi', 'r-email', 'r-kogemus', 'r-vanus', 'r-nousolek'],
    invalid: [
      ['#r-email', 'mari@', 'r-email'],
      ['#r-osalejad', '0', 'r-osalejad'],
      ['#r-osalejad', '5', 'r-osalejad'],
      ['#r-telefon', '+372', 'r-telefon'],
      ['#r-telefon', '5551234', 'r-telefon'],
      ['#r-nimi', '   ', 'r-nimi'],
    ],
  },
  donate: {
    url: '/registreerimine/',
    id: '#annetusvorm',
    table: 'donations',
    fill: async (page, p) => {
      await page.locator('label:has(input[name="summa"][value="60"])').click();
      await page.locator('label:has(input[name="sagedus"][value="uhekordne"])').click();
      await page.locator('#a-nimi').fill(p.nimi);
      await page.locator('#a-email').fill(p.email);
      await page.locator('#a-nousolek').check();
    },
    thanks: 'annetus on kirja pandud',
    empty: ['a-summa', 'a-sagedus', 'a-email', 'a-nousolek'],
    invalid: [['#a-email', 'mari@', 'a-email']],
  },
};

const form = (page, f) => page.locator(f.id);
const summary = (page, f) => form(page, f).locator('[data-form-summary]');
const successOf = (page, f) => form(page, f).locator('xpath=..').locator('[data-form-success]');
const submit = (page, f) => form(page, f).locator('[type="submit"]').click();
// the form's own checks switched off, so that what the server does with bad input can be seen
const noNativeChecks = (page, f) => form(page, f).evaluate((el) => (el.noValidate = true));
const count = (f) => app.row(`SELECT COUNT(*) AS n FROM ${f.table}`).n;

/** The errors the visitor sees: a visible summary that names every field, and a message at each field. */
async function errorsShown(page, f, ids, mode) {
  const box = summary(page, f);
  await expect(box).toBeVisible();
  const links = await box.locator('li a').evaluateAll((list) => list.map((a) => a.getAttribute('href').slice(1)));
  expect(links.sort(), 'the summary names the wrong fields').toEqual([...ids].sort());
  for (const id of ids) {
    const at = page.locator(`[id="${id}"]`);
    const message = await at.evaluate((el) => {
      const group = el.closest('fieldset.form-field') || el.closest('.form-field');
      return group?.querySelector('.form-field__error:not([hidden])')?.textContent.trim() || '';
    });
    expect(message, `${id}: a message at the field`).not.toBe('');
  }
  // the page's own script moves the focus to the summary; without it the browser can't
  if (scripted(mode)) await expect(box, 'focus on the summary').toBeFocused();
}

for (const [name, f] of Object.entries(FORMS)) {
  test.describe(name, () => {
    for (const mode of MODES) {
      test.describe(mode, () => {
        if (mode === 'no JavaScript') test.use({ javaScriptEnabled: false });

        test(`empty, then each wrong field: nothing is stored (${name}, ${mode})`, async ({ page }) => {
          test.setTimeout(120_000);
          const problems = watch(page);
          if (mode !== 'JavaScript') page.on('console', () => {});
          await prepare(page, mode);
          const before = { rows: count(f), mails: app.mails().length, seats: seats() };
          const open = async () => {
            await page.goto(f.url);
            await page.waitForLoadState('load');
            if (!scripted(mode)) await noNativeChecks(page, f);
          };
          await open();
          await submit(page, f);
          await errorsShown(page, f, f.empty, mode);
          for (const [field, value, id] of f.invalid) {
            await open();
            await f.fill(page, person());
            const input = page.locator(field);
            // a number field refuses letters in the browser itself; these values it accepts
            await input.fill(value);
            await submit(page, f);
            await errorsShown(page, f, [id], mode);
            // what was typed elsewhere is still there
            const kept = name === 'contact' ? '#k-sonum' : name === 'register' ? '#r-nimi' : '#a-nimi';
            if (kept !== field) await expect(page.locator(kept)).not.toHaveValue('');
          }
          expect({ rows: count(f), mails: app.mails().length, seats: seats() }).toEqual(before);
          await expect(page.getByText(f.thanks)).toHaveCount(0);
          // a refused form is answered with 422 or 409, which the browser notes in its console
          expect(problems.filter((p) => !/\b(422|409)\b/.test(p) && !/requestfailed|net::ERR_FAILED/.test(p))).toEqual(
            [],
          );
        });

        test(`valid: one row, the mails, then the thank-you (${name}, ${mode})`, async ({ page }) => {
          await prepare(page, mode);
          const p = person();
          const before = seats();
          await page.goto(f.url);
          await page.waitForLoadState('load');
          await f.fill(page, p);
          await submit(page, f);
          const success = successOf(page, f);
          await expect(success).toBeVisible();
          await expect(success).toContainText(f.thanks);
          await expect(form(page, f)).toBeHidden();
          const rows = rowsFor(f.table, p.email);
          expect(rows).toHaveLength(1);
          if (name === 'register') {
            expect(rows[0]).toMatchObject({ name: p.nimi, participants: 2, total_eur: 2 * price() });
            expect(seats()).toBe(before - 2);
            expect(mailsTo(p.email), 'confirmation to the participant').toHaveLength(1);
            expect(mailsAbout(p.email), 'participant and centre').toHaveLength(2);
            await expect(success).toContainText(`Kinnituse saadame aadressile ${p.email}`);
          } else if (name === 'donate') {
            expect(rows[0]).toMatchObject({ name: p.nimi, amount_cents: 6000, frequency: 'once' });
            expect(mailsTo(p.email)).toHaveLength(1);
          } else {
            expect(rows[0]).toMatchObject({ name: p.nimi, topic: 'uldine' });
            expect(mailsAbout(p.email)).toHaveLength(1);
          }
          // the visitor has to see the answer without looking for it
          await expect(success, 'the thank-you is on the screen').toBeInViewport();
        });
      });
    }

    test(`a double press sends one (${name})`, async ({ page }) => {
      await page.route('**/*', async (route) => {
        if (route.request().method() === 'POST') await new Promise((done) => setTimeout(done, 2500));
        await route.continue();
      });
      const posts = [];
      page.on('request', (r) => r.method() === 'POST' && posts.push(r.url()));
      const p = person();
      const before = seats();
      await page.goto(f.url);
      await page.waitForLoadState('load');
      await f.fill(page, p);
      const button = form(page, f).locator('[type="submit"]');
      await button.scrollIntoViewIfNeeded();
      await button.focus();
      const box = await button.boundingBox();
      const at = [box.x + box.width / 2, box.y + box.height / 2];
      // the mouse and the keyboard do not wait for an answer the way locator.click() does
      await page.mouse.click(...at);
      await page.waitForTimeout(700);
      await page.mouse.click(...at);
      await page.keyboard.press('Enter');
      await expect(successOf(page, f)).toBeVisible();
      expect(posts).toHaveLength(1);
      expect(rowsFor(f.table, p.email)).toHaveLength(1);
      if (name === 'register') expect(seats()).toBe(before - 2);
    });

    test(`the same again within 10 minutes is one row (${name})`, async ({ page }) => {
      const p = person();
      const before = seats();
      const send = async (extra) => {
        await page.goto(f.url);
        await page.waitForLoadState('load');
        await f.fill(page, p);
        if (extra) await extra();
        await submit(page, f);
        await expect(successOf(page, f)).toContainText(f.thanks);
      };
      await send();
      const mails = mailsAbout(p.email).length;
      await send();
      expect(rowsFor(f.table, p.email)).toHaveLength(1);
      expect(mailsAbout(p.email), 'no second mail for an identical repeat').toHaveLength(mails);
      if (name === 'register') {
        expect(seats()).toBe(before - 2);
        await expect(successOf(page, f)).not.toContainText('Kinnituse saadame');
        await send(() => page.locator('#r-telefon').fill('+372 5555 0000'));
        expect(rowsFor(f.table, p.email)).toMatchObject([{ phone: '+372 5555 0000' }]);
        expect(seats()).toBe(before - 2);
        expect(mailsTo(p.email), 'the participant gets one mail').toHaveLength(1);
        expect(mailsAbout(p.email), 'the centre hears of the correction').toHaveLength(mails + 1);
      }
      if (name === 'donate') {
        await send(() => page.locator('#a-sonum').fill('Parandatud sõnum'));
        expect(rowsFor(f.table, p.email)).toMatchObject([{ message: 'Parandatud sõnum' }]);
      }
    });

    for (const mode of ['JavaScript', 'no JavaScript']) {
      test.describe(`expired, ${mode}`, () => {
        if (mode === 'no JavaScript') test.use({ javaScriptEnabled: false });
        test(`an expired form says so and stores nothing (${name}, ${mode})`, async ({ page, context }) => {
          const p = person();
          const before = seats();
          await page.goto(f.url);
          await page.waitForLoadState('load');
          await f.fill(page, p);
          await context.clearCookies();
          await submit(page, f);
          await expect(page.locator('h1')).toHaveText('Vorm aegus');
          await expect(page.getByText('vormi ei saadetud')).toBeVisible();
          await expect(page.getByRole('link', { name: 'Avaleht' })).toBeVisible();
          expect(rowsFor(f.table, p.email)).toHaveLength(0);
          expect(seats()).toBe(before);
          // and Back gives the form with what was typed, ready for another try
          await page.goBack();
          await expect(form(page, f)).toBeVisible();
        });
      });
    }

    test(`after ten tries the answer says to wait, and keeps what was typed (${name})`, async ({ page }) => {
      // one visitor address for this test only
      const headers = { 'x-forwarded-for': `192.0.2.${10 + Object.keys(FORMS).indexOf(name)}` };
      await page.setExtraHTTPHeaders(headers);
      const p = person();
      await page.goto(f.url);
      await page.waitForLoadState('load');
      const target = await form(page, f).getAttribute('action');
      const token = await form(page, f).locator('[name="_csrf"]').inputValue();
      for (let i = 0; i < 10; i++)
        expect((await page.request.post(target, { headers, form: { _csrf: token } })).status()).toBe(422);
      await f.fill(page, p);
      await submit(page, f);
      const box = summary(page, f);
      await expect(box).toContainText('Liiga palju');
      await expect(page.getByText(f.thanks)).toHaveCount(0);
      expect(rowsFor(f.table, p.email)).toHaveLength(0);
      await expect(box, 'the message is on the screen').toBeInViewport();
    });
  });
}

test.describe('register: places and price', () => {
  test('the total follows the number of people and is what gets stored', async ({ page }) => {
    await page.goto('/registreerimine/');
    await page.locator('#r-ekspeditsioon').selectOption(SLUG);
    for (const people of [1, 3, 4, 2]) {
      await page.locator('#r-osalejad').fill(String(people));
      const want = `${String(people * price()).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} €`;
      await expect.poll(async () => spaces(await page.locator('[data-sum-total]').textContent())).toBe(want);
      expect(spaces(await page.locator('[data-sum-inline]').textContent())).toBe(want);
    }
  });

  test('a full expedition is marked, can not be picked and can not be booked by address', async ({ page }) => {
    setSeats(0);
    await page.goto(`/ekspeditsioonid/${SLUG}/`);
    await expect(page.getByText('Kohad on täis').first()).toBeVisible();
    await page.goto(`/registreerimine/?ekspeditsioon=${SLUG}`);
    await expect(page.locator(`#r-ekspeditsioon option[value="${SLUG}"]`)).toBeDisabled();
    await expect(page.locator('#r-ekspeditsioon')).toHaveValue('');
    await expect(page.locator('#r-ekspeditsioon-viga')).toContainText('enam vabu kohti pole');
  });

  for (const [left, field, text] of [
    [0, 'r-ekspeditsioon', 'enam vabu kohti pole'],
    [1, 'r-osalejad', 'vabu kohti ainult 1'],
  ]) {
    for (const mode of ['JavaScript', 'no JavaScript']) {
      test.describe(mode, () => {
        if (mode === 'no JavaScript') test.use({ javaScriptEnabled: false });
        test(`places taken while the form was open: ${left} left (${mode})`, async ({ page }) => {
          const f = FORMS.register;
          const p = person();
          await page.goto(f.url);
          await page.waitForLoadState('load');
          await f.fill(page, p);
          setSeats(left);
          await submit(page, f);
          const box = summary(page, f);
          await expect(box).toBeVisible();
          await expect(page.locator(`#${field}-viga`)).toContainText(text);
          await expect(page.getByText(f.thanks)).toHaveCount(0);
          expect(rowsFor(f.table, p.email)).toHaveLength(0);
          expect(seats()).toBe(left);
          await expect(box, 'the error is on the screen').toBeInViewport();
        });
      });
    }
  }
});

test('an error that only the server finds takes the focus', async ({ page }) => {
  const f = FORMS.register;
  await page.goto(f.url);
  await page.waitForLoadState('load');
  await f.fill(page, person());
  setSeats(0);
  await submit(page, f);
  await expect(summary(page, f)).toBeVisible();
  await expect(summary(page, f), 'focus on the summary, as with the errors the page finds itself').toBeFocused();
});

test('the thank-you of a real submission takes the focus', async ({ page }) => {
  for (const f of Object.values(FORMS)) {
    await page.goto(f.url);
    await page.waitForLoadState('load');
    await f.fill(page, person());
    await submit(page, f);
    await expect(successOf(page, f)).toContainText(f.thanks);
    await expect.soft(successOf(page, f), `${f.id}: focus on the thank-you, as in module 3`).toBeFocused();
  }
});

test('success ring respects reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const f of Object.values(FORMS)) {
    await page.goto(f.url);
    await page.waitForLoadState('load');
    await f.fill(page, person());
    await submit(page, f);
    await expect(successOf(page, f)).toBeVisible();
    await page.waitForTimeout(500);
    const state = await page.evaluate(() => ({
      canvas: document.querySelectorAll('canvas').length,
      moving: document
        .getAnimations()
        .filter((a) => a.playState === 'running' && a.effect.getComputedTiming().duration > 20).length,
      rings: document.querySelectorAll('[class*="ring"]').length,
    }));
    expect(state, f.id).toEqual({ canvas: 0, moving: 0, rings: 0 });
  }
});
