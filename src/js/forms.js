// Contact, registration and donation forms (front-end only, nothing is sent anywhere).
// The HTML keeps the native validation attributes (required, type, min/max, maxlength) so the browser
// still checks the form without JS. With JS: novalidate, then our own checks with
// messages next to each field (aria-invalid + aria-describedby), an error summary that takes focus,
// and the success state. Module 4 sends the forms to a server.

import { successRing } from './ring.js';
import { rollTo } from './roll.js';

const NBSP = '\u00A0';
const num = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
// a@b.cc: one @, no spaces, a dot in the domain part
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// country-code form: + then 7–15 digits, spaces allowed between them
const PHONE = /^\+[0-9][0-9 ]{6,17}$/;
const digits = (s) => s.replace(/\D/g, '').length;

const MSG = {
  email: {
    empty: 'Kirjuta oma e-posti aadress.',
    bad: 'Kontrolli e-posti aadressi. Õige kuju on näiteks nimi@domeen.ee.',
  },
  summary: (n) =>
    n === 1 ? 'Vormis on 1 viga. Paranda see ja proovi uuesti.' : `Vormis on ${n} viga. Paranda need ja proovi uuesti.`,
};

const val = (form, name) => {
  const el = form.elements[name];
  return el ? String(el.value ?? '').trim() : '';
};
const checked = (form, name) => Boolean(form.querySelector(`[name="${name}"]:checked`));

function emailError(v) {
  if (!v) return MSG.email.empty;
  if (!EMAIL.test(v)) return MSG.email.bad;
  return '';
}

// The donation amount: a card, or "Muu summa" + the own amount field.
function amountOf(form) {
  const choice = form.querySelector('[name="summa"]:checked');
  if (!choice) return { error: 'Vali summa või kirjuta oma summa.', field: 'summa' };
  if (choice.value !== 'muu') return { value: Number(choice.value) };
  const raw = val(form, 'muu_summa').replace(/\s/g, '').replace(',', '.');
  if (!raw) return { error: 'Vali summa või kirjuta oma summa.', field: 'muu_summa' };
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return { error: 'Kirjuta summa numbritega, näiteks 40.', field: 'muu_summa' };
  const n = Number(raw);
  if (n < 5) return { error: 'Väikseim annetus on 5 €.', field: 'muu_summa' };
  if (n > 10000)
    return {
      error: 'Suurim annetus selles vormis on 10 000 €. Suurema toetuse jaoks kirjuta meile.',
      field: 'muu_summa',
    };
  return { value: n };
}
const euro = (n) => (Number.isInteger(n) ? num(n) : n.toFixed(2).replace('.', ','));

function selectedExpedition(form) {
  const sel = form.elements.ekspeditsioon;
  const opt = sel && sel.selectedOptions[0];
  if (!opt || !opt.value) return null;
  return {
    slug: opt.value,
    name: opt.dataset.name,
    date: opt.dataset.date,
    price: Number(opt.dataset.price),
    seats: Number(opt.dataset.seats),
  };
}

// Each validator returns [fieldName, message] pairs in the order of the fields on the page.
const RULES = {
  contact(form) {
    const errors = [];
    const name = val(form, 'nimi');
    if (!name) errors.push(['nimi', 'Kirjuta oma nimi.']);
    else if (name.length > 100) errors.push(['nimi', 'Nimi võib olla kuni 100 märki.']);
    const e = emailError(val(form, 'email'));
    if (e) errors.push(['email', e]);
    if (!checked(form, 'teema')) errors.push(['teema', 'Vali sõnumi teema.']);
    const msg = val(form, 'sonum');
    if (!msg) errors.push(['sonum', 'Kirjuta oma sõnum.']);
    else if (msg.length < 10) errors.push(['sonum', 'Sõnum peab olema vähemalt 10 märki pikk.']);
    else if (msg.length > 2000) errors.push(['sonum', 'Sõnum võib olla kuni 2 000 märki.']);
    if (!checked(form, 'nousolek')) errors.push(['nousolek', 'Sõnumi saatmiseks pead andma nõusoleku.']);
    return errors;
  },
  register(form) {
    const errors = [];
    const exp = selectedExpedition(form);
    if (!exp) errors.push(['ekspeditsioon', 'Vali ekspeditsioon.']);
    else if (exp.seats === 0)
      errors.push([
        'ekspeditsioon',
        'Sellele ekspeditsioonile enam vabu kohti pole. Vali mõni teine või kirjuta meile ootenimekirja jaoks.',
      ]);
    const raw = val(form, 'osalejad');
    const n = Number(raw);
    if (!/^\d+$/.test(raw) || n < 1 || n > 4) errors.push(['osalejad', 'Osalejate arv peab olema 1 kuni 4.']);
    else if (exp && exp.seats > 0 && n > exp.seats)
      errors.push(['osalejad', `Sellel ekspeditsioonil on vabu kohti ainult ${exp.seats}.`]);
    if (!val(form, 'nimi')) errors.push(['nimi', 'Kirjuta oma ees- ja perekonnanimi.']);
    const e = emailError(val(form, 'email'));
    if (e) errors.push(['email', e]);
    const phone = val(form, 'telefon');
    if (phone && (!PHONE.test(phone) || digits(phone) < 7 || digits(phone) > 15)) {
      errors.push(['telefon', 'Kontrolli telefoninumbrit. Kasuta riigikoodiga kuju, näiteks +372 000 0001.']);
    }
    if (!checked(form, 'kogemus')) errors.push(['kogemus', 'Vali oma kogemuse tase.']);
    if (!checked(form, 'vanus')) errors.push(['vanus', 'Ekspeditsioonidel saavad osaleda vähemalt 18-aastased.']);
    if (!checked(form, 'nousolek')) errors.push(['nousolek', 'Registreerumiseks pead andma nõusoleku.']);
    return errors;
  },
  donate(form) {
    const errors = [];
    const a = amountOf(form);
    if (a.error) errors.push([a.field, a.error]);
    if (!checked(form, 'sagedus')) errors.push(['sagedus', 'Vali, kas annetus on ühekordne või igakuine.']);
    const e = emailError(val(form, 'email'));
    if (e) errors.push(['email', e]);
    if (!checked(form, 'nousolek')) errors.push(['nousolek', 'Annetamiseks pead andma nõusoleku.']);
    return errors;
  },
};

const SUCCESS = {
  contact: (form) =>
    `Aitäh, ${val(form, 'nimi')}. Sõnum on kätte saadud ja vastame aadressile ${val(form, 'email')} kahe tööpäeva jooksul.`,
  register(form) {
    const exp = selectedExpedition(form);
    const n = Number(val(form, 'osalejad'));
    const places = n === 1 ? '1 koht' : `${n} kohta`;
    return `Aitäh, ${val(form, 'nimi')}. Registreerimine on vastu võetud: ${places} ekspeditsioonil „${exp.name}“, ${exp.date}. Kinnituse saadame aadressile ${val(form, 'email')}. Kuna see on õppetöö leht, päris kinnitust ega arvet ei tule.`;
  },
  donate(form) {
    const sum = euro(amountOf(form).value);
    return form.querySelector('[name="sagedus"]:checked').value === 'igakuine'
      ? `Aitäh. Sinu igakuine ${sum}${NBSP}€ annetus on kirja pandud. Kuna see on õppetöö leht, raha ei liigu ja makseid ei tehta.`
      : `Aitäh. Sinu ${sum}${NBSP}€ annetus on kirja pandud. Kuna see on õppetöö leht, raha ei liikunud ja makset ei tehtud.`;
  },
};

// ---------- error display ----------
// The element that carries aria-invalid / receives focus for a field name.
function controlsOf(form, name) {
  return [...form.querySelectorAll(`[name="${name}"]`)];
}
function errorElOf(form, name) {
  const first = controlsOf(form, name)[0];
  if (!first) return null;
  const group = first.closest('fieldset.form-field') || first.closest('.form-field');
  return group ? group.querySelector('.form-field__error') : null;
}

function setError(form, name, message) {
  const el = errorElOf(form, name);
  const controls = controlsOf(form, name);
  const group = controls[0]?.closest('fieldset.form-field');
  if (el) {
    el.textContent = message;
    el.hidden = !message;
  }
  controls.forEach((c) => {
    if (message) c.setAttribute('aria-invalid', 'true');
    else c.removeAttribute('aria-invalid');
  });
  // radios inside a fieldset: each radio points at the group's error while it shows
  if (group && el) {
    controls.forEach((c) => {
      const ids = (c.getAttribute('aria-describedby') || '').split(' ').filter((id) => id && id !== el.id);
      if (message) ids.push(el.id);
      if (ids.length) c.setAttribute('aria-describedby', ids.join(' '));
      else c.removeAttribute('aria-describedby');
    });
  }
}

function showSummary(form, errors) {
  const box = form.querySelector('[data-form-summary]');
  const list = box.querySelector('[data-summary-list]');
  box.querySelector('[data-summary-title]').textContent = MSG.summary(errors.length);
  list.replaceChildren(
    ...errors.map(([name, message]) => {
      const li = document.createElement('li');
      const a = document.createElement('a');
      const target = controlsOf(form, name)[0];
      a.href = `#${target.id || target.closest('[id]').id}`;
      a.textContent = message;
      a.addEventListener('click', (e) => {
        e.preventDefault();
        target.focus();
      });
      li.append(a);
      return li;
    }),
  );
  box.hidden = false;
  box.focus();
}

// A field that is hidden now can't have an error: its line leaves the summary, and an empty summary goes too.
function dropFromSummary(form, name) {
  const box = form.querySelector('[data-form-summary]');
  const link = box.querySelector(`a[href="#${controlsOf(form, name)[0].id}"]`);
  if (!link) return;
  link.closest('li').remove();
  const left = box.querySelectorAll('li').length;
  if (left) box.querySelector('[data-summary-title]').textContent = MSG.summary(left);
  else box.hidden = true;
}

export function initForms() {
  const forms = [...document.querySelectorAll('form[data-form]')];
  forms.forEach((form) => {
    const kind = form.dataset.form;
    const rules = RULES[kind];
    if (!rules) return;
    form.noValidate = true;
    let submitted = false;
    let shown = new Set();

    const refresh = () => {
      if (!submitted) return;
      const errors = rules(form);
      const now = new Set(errors.map(([n]) => n));
      // clear fixed fields; update messages of fields that were already flagged
      shown.forEach((n) => {
        if (!now.has(n)) setError(form, n, '');
      });
      errors.forEach(([n, m]) => {
        if (shown.has(n)) setError(form, n, m);
      });
      shown = new Set([...shown].filter((n) => now.has(n)));
    };
    form.addEventListener('input', refresh);
    form.addEventListener('change', refresh);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      submitted = true;
      const errors = rules(form);
      shown.forEach((n) => setError(form, n, ''));
      errors.forEach(([n, m]) => setError(form, n, m));
      shown = new Set(errors.map(([n]) => n));
      if (errors.length) {
        showSummary(form, errors);
        return;
      }
      form.querySelector('[data-form-summary]').hidden = true;
      // No request here. Show the "sending" label for a moment, then the success state.
      const button = form.querySelector('[type="submit"]');
      const label = button.textContent;
      button.textContent = button.dataset.busyText;
      button.disabled = true;
      const text = SUCCESS[kind](form);
      setTimeout(() => {
        const block = form.closest('[data-form-block]');
        const success = block.querySelector('[data-form-success]');
        success.querySelector('[data-success-text]').textContent = text;
        form.hidden = true;
        success.hidden = false;
        success.focus();
        // the page got shorter, and Safari's own focus scroll can leave a phone just below the message (donation form)
        if (success.getBoundingClientRect().top < 0) success.scrollIntoView({ block: 'center' });
        successRing(success); // after the message and the focus, so it delays neither
        button.textContent = label;
        button.disabled = false;
      }, 400);
    });
  });

  // module 4: the server sends the page back with the success block already open (never so in module 3)
  document.querySelectorAll('[data-form-success]:not([hidden])').forEach(successRing);

  initContactExtras();
  initRegisterExtras();
  initDonateExtras();
}

// ---------- page extras ----------
// /kontakt/?teema=ekspeditsioon&ekspeditsioon=<slug>: preselect the topic and the expedition.
function initContactExtras() {
  const form = document.querySelector('form[data-form="contact"]');
  if (!form) return;
  const params = new URLSearchParams(location.search);
  const topic = params.get('teema');
  const radio = topic && form.querySelector(`[name="teema"][value="${CSS.escape(topic)}"]`);
  if (radio) radio.checked = true;
  const sel = form.elements.ekspeditsioon;
  const slug = params.get('ekspeditsioon');
  if (slug && [...sel.options].some((o) => o.value === slug)) sel.value = slug;

  // the expedition select shows only for "Ekspeditsioonil osalemine"
  const wrap = form.querySelector('[data-show-for-topic]');
  const sync = () => {
    const on = form.querySelector('[name="teema"]:checked')?.value === wrap.dataset.showForTopic;
    wrap.hidden = !on;
  };
  form.addEventListener('change', (e) => {
    if (e.target.name === 'teema') sync();
  });
  sync();
}

// /registreerimine/?ekspeditsioon=<slug>: preselect; the date, seats help and price summary follow the choice.
function initRegisterExtras() {
  const form = document.querySelector('form[data-form="register"]');
  if (!form) return;
  const sel = form.elements.ekspeditsioon;
  const count = form.elements.osalejad;
  const dateEl = form.querySelector('[data-reg-date]');
  const seatsHelp = form.querySelector('[data-seats-help]');
  const sum = document.querySelector('[data-reg-summary]');
  const out = (k) => sum.querySelector(`[data-sum-${k}]`);
  const inline = form.querySelector('[data-sum-inline]');

  // The total rolls to its new value when the visitor changes something (roll.js), never at load
  const update = (setTotal = rollTo) => {
    const exp = selectedExpedition(form);
    const n = Number(count.value);
    const okCount = Number.isInteger(n) && n >= 1 && n <= 4;
    dateEl.value = exp ? exp.date : '';
    seatsHelp.hidden = !exp;
    seatsHelp.textContent = exp ? `Vabu kohti: ${exp.seats}.` : '';
    if (exp) count.max = String(Math.min(4, exp.seats || 4));
    out('name').textContent = exp ? exp.name : '–';
    out('date').textContent = exp ? exp.date : '–';
    out('count').textContent = okCount ? String(n) : '–';
    const total = exp && okCount ? `${num(n * exp.price)}${NBSP}€` : '–';
    setTotal(out('total'), total);
    if (inline) setTotal(inline, total); // the same total right before the button (phones/tablets)
  };

  const slug = new URLSearchParams(location.search).get('ekspeditsioon');
  const opt = slug && [...sel.options].find((o) => o.value === slug);
  if (opt && !opt.disabled) sel.value = slug;
  update((el, text) => {
    el.textContent = text;
  });
  if (opt && opt.disabled) {
    // a full expedition from a link: not selectable, say why next to the field
    setError(
      form,
      'ekspeditsioon',
      'Sellele ekspeditsioonile enam vabu kohti pole. Vali mõni teine või kirjuta meile ootenimekirja jaoks.',
    );
  }
  sel.addEventListener('change', () => {
    if (sel.value) setError(form, 'ekspeditsioon', '');
    update();
  });
  count.addEventListener('input', () => update());
}

// Donation: the own-amount field shows only for "Muu summa"; the button names the sum.
function initDonateExtras() {
  const form = document.querySelector('form[data-form="donate"]');
  if (!form) return;
  const otherField = form.querySelector('[data-other-field]');
  const other = form.elements.muu_summa;
  const button = form.querySelector('[data-donate-button]');

  const update = () => {
    const choice = form.querySelector('[name="summa"]:checked');
    const isOther = choice?.value === 'muu';
    otherField.hidden = !isOther;
    if (!isOther) dropFromSummary(form, 'muu_summa');
    const a = amountOf(form);
    const monthly = form.querySelector('[name="sagedus"]:checked')?.value === 'igakuine';
    const text = a.value ? `Anneta ${euro(a.value)}${NBSP}€${monthly ? ' kuus' : ''}` : 'Anneta';
    // Leaving the amount field fires "change" in the middle of a press on this button. Safari drops the press if the
    // button's text node is replaced then, so the same text is never written again.
    if (button.textContent !== text) button.textContent = text;
  };
  form.addEventListener('change', (e) => {
    update();
    if (e.target.name === 'summa' && e.target.value === 'muu') other.focus();
  });
  other.addEventListener('input', update);
  update();
}
