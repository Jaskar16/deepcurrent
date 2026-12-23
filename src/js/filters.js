// /ekspeditsioonid/: live filters + sorting. Without JS the form is hidden and the full list shows.
// State lives in the URL query (?kategooria=&asukoht=&sugavus=&kestus=&jarjesta=), so a filtered
// list can be shared, reloaded and stepped through with Back/Forward (pushState + popstate).

import { glide, stopGlide } from './glide.js';
import { settleSinks } from './sink.js';

const KEYS = ['kategooria', 'asukoht', 'sugavus', 'kestus', 'jarjesta'];
const FILTER_KEYS = ['asukoht', 'sugavus', 'kestus'];
const DEFAULT_SORT = 'kuupaev';

const SORTS = {
  kuupaev: (a, b) => a.dataset.start.localeCompare(b.dataset.start),
  'hind-odavam': (a, b) => a.dataset.price - b.dataset.price,
  'hind-kallim': (a, b) => b.dataset.price - a.dataset.price,
  sugavus: (a, b) => b.dataset.depth - a.dataset.depth,
  kestus: (a, b) => a.dataset.days - b.dataset.days,
};

// which data-* attribute each filter reads
const MATCH = { kategooria: 'cat', asukoht: 'ocean', sugavus: 'depthBand', kestus: 'daysBand' };

const countText = (n) => (n === 1 ? 'Leitud 1 ekspeditsioon' : `Leitud ${n} ekspeditsiooni`);

export function initFilters() {
  const form = document.querySelector('[data-filters]');
  if (!form) return;
  const list = document.querySelector('[data-results]');
  const items = [...list.children];
  const countEl = document.querySelector('[data-results-count]');
  const empty = document.querySelector('[data-empty]');
  const toggle = form.querySelector('[data-filters-toggle]');
  const panel = form.querySelector('[data-filters-panel]');
  const narrow = matchMedia('(max-width: 47.99em)');

  // ----- read / write the form state -----
  const read = () => {
    const fd = new FormData(form);
    const s = {};
    for (const k of KEYS) s[k] = fd.get(k) || '';
    if (!(s.jarjesta in SORTS)) s.jarjesta = DEFAULT_SORT;
    return s;
  };
  const write = (s) => {
    for (const k of KEYS) {
      const value = s[k] || (k === 'jarjesta' ? DEFAULT_SORT : '');
      const field = form.elements[k];
      if (field instanceof RadioNodeList) {
        const match = [...field].find((r) => r.value === value) || [...field].find((r) => r.value === '');
        match.checked = true;
      } else if (field) {
        field.value = [...field.options].some((o) => o.value === value) ? value : field.options[0].value;
      }
    }
  };
  const fromUrl = () => {
    const p = new URLSearchParams(location.search);
    const s = {};
    for (const k of KEYS) s[k] = p.get(k) || '';
    return s;
  };
  const toQuery = (s) => {
    const p = new URLSearchParams();
    for (const k of KEYS) {
      if (s[k] && !(k === 'jarjesta' && s[k] === DEFAULT_SORT)) p.set(k, s[k]);
    }
    const q = p.toString();
    return q ? `?${q}` : location.pathname;
  };

  // ----- apply: hide/show, sort, count -----
  const apply = (s) => {
    let shown = 0;
    for (const li of items) {
      const ok = Object.entries(MATCH).every(([k, attr]) => !s[k] || li.dataset[attr] === s[k]);
      li.hidden = !ok;
      if (ok) shown += 1;
    }
    [...items].sort(SORTS[s.jarjesta]).forEach((li) => list.append(li));
    countEl.textContent = countText(shown);
    empty.hidden = shown !== 0;
    list.hidden = shown === 0;
    const active = FILTER_KEYS.filter((k) => s[k]).length;
    toggle.textContent = active ? `Filtrid (${active})` : 'Filtrid';
  };

  const commit = () => {
    const s = read();
    settleSinks(list);
    glide(list, () => apply(s));
    const url = toQuery(s);
    if (url !== location.pathname + location.search) history.pushState(s, '', url);
  };

  // ----- mobile: the three filters sit behind "Filtrid" -----
  const setOpen = (open) => {
    toggle.setAttribute('aria-expanded', String(open));
    panel.classList.toggle('is-open', open);
  };
  toggle.hidden = false;
  toggle.addEventListener('click', () => setOpen(toggle.getAttribute('aria-expanded') !== 'true'));
  narrow.addEventListener('change', () => setOpen(false));

  form.addEventListener('change', commit);
  form.addEventListener('submit', (e) => {
    // "Näita tulemusi" (phones): the list is already live, so just close the panel and go to the count
    e.preventDefault();
    commit();
    setOpen(false);
    countEl.setAttribute('tabindex', '-1');
    countEl.focus();
  });
  const reset = () => {
    write({ jarjesta: read().jarjesta });
    commit();
  };
  form.addEventListener('reset', (e) => {
    e.preventDefault();
    reset();
  });
  document.querySelector('[data-filters-clear]').addEventListener('click', () => {
    reset();
    form.querySelector('input[name="kategooria"]:checked').focus();
  });

  window.addEventListener('popstate', () => {
    const s = fromUrl();
    write(s);
    settleSinks(list);
    stopGlide(list); // Back/Forward: at once, the browser moves the scroll position itself
    apply(read());
  });

  // initial state from the URL (shared link or reload)
  write(fromUrl());
  apply(read());
}
