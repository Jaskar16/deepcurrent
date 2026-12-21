// DeepCurrent moodul 3: small progressive enhancements. Every feature works without this file:
// the menu links stay visible, the slider is a swipeable scroll-snap list, the gauge is a static scale.
import { ZONES, depthPercent, zoneIndex } from './depth.js';
import { initFilters } from './filters.js';
import { initCarousel } from './carousel.js';
import { initForms } from './forms.js';

const NBSP = '\u00A0';
const formatDepth = (m) => String(Math.round(m)).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);

// ---------- Mobile menu ----------
function initMenu() {
  const toggle = document.querySelector('.menu-toggle');
  const nav = document.getElementById('peamenuu');
  if (!toggle || !nav) return;
  const label = toggle.querySelector('.menu-toggle__label');
  toggle.hidden = false;

  const set = (open) => {
    toggle.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('is-open', open);
    label.textContent = open ? label.dataset.close : label.dataset.open;
  };
  toggle.addEventListener('click', () => set(toggle.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
      set(false);
      toggle.focus();
    }
  });
  nav.addEventListener('click', (e) => {
    if (e.target.closest('a')) set(false);
  });
  // back to desktop width: reset the panel state
  matchMedia('(min-width: 64em)').addEventListener('change', (e) => { if (e.matches) set(false); });
}

// ---------- Hero: the phone crop has its own alt text (no submersible in it) ----------
function initHeroAlt() {
  const img = document.querySelector('.hero__media img');
  if (!img || !img.dataset.altPhone) return;
  const desktopAlt = img.alt;
  const mq = matchMedia('(max-width: 47.99em)');
  const apply = () => { img.alt = mq.matches ? img.dataset.altPhone : desktopAlt; };
  apply();
  mq.addEventListener('change', apply);
}

// ---------- Slider ----------
function initSlider() {
  const root = document.querySelector('[data-slider]');
  if (!root) return;
  const section = root.closest('section');
  const track = root.querySelector('[data-slider-track]');
  const slides = [...track.children];
  const prev = section.querySelector('[data-slider-prev]');
  const next = section.querySelector('[data-slider-next]');
  const dots = [...section.querySelectorAll('[data-slider-dot]')];
  section.querySelector('.slider-controls').hidden = false;
  section.querySelector('.slider-dots').hidden = false;

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let current = 0;

  const goTo = (i) => {
    const index = Math.max(0, Math.min(slides.length - 1, i));
    const padding = parseFloat(getComputedStyle(track).scrollPaddingInlineStart) || 0;
    track.scrollTo({ left: slides[index].offsetLeft - padding, behavior: reduce.matches ? 'auto' : 'smooth' });
  };

  const update = (index) => {
    current = index;
    dots.forEach((d, i) => d.setAttribute('aria-current', String(i === index)));
    prev.disabled = index === 0;
    // the last slide may never reach the start edge: stop "next" when the track is at its end
    next.disabled = index === slides.length - 1 || track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
  };

  // The slide nearest the start edge is current (cheap: read on scroll end, rAF-throttled).
  let ticking = false;
  const measure = () => {
    ticking = false;
    const padding = parseFloat(getComputedStyle(track).scrollPaddingInlineStart) || 0;
    const x = track.scrollLeft + padding;
    let best = 0;
    slides.forEach((s, i) => {
      if (Math.abs(s.offsetLeft - x) < Math.abs(slides[best].offsetLeft - x)) best = i;
    });
    if (track.scrollLeft + track.clientWidth >= track.scrollWidth - 2) best = Math.max(best, slides.length - 1);
    update(best);
  };
  track.addEventListener('scroll', () => {
    if (!ticking) { ticking = true; requestAnimationFrame(measure); }
  }, { passive: true });

  prev.addEventListener('click', () => goTo(current - 1));
  next.addEventListener('click', () => goTo(current + 1));
  dots.forEach((d, i) => d.addEventListener('click', () => goTo(i)));
  track.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); goTo(current + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(current - 1); }
  });
  measure();
}

// ---------- Depth gauge ----------
// Each section names the depth range it stands for (data-depth-from/to). The viewport's middle line
// decides the depth: linear inside the section in view. Read-only work per frame (no layout writes
// besides one custom property and one text node).
function initGauge() {
  const gauge = document.querySelector('.gauge');
  // detail pages: the gauge is set at build time to the expedition's own depth; nothing to track
  if (!gauge || gauge.hasAttribute('data-gauge-static')) return;
  const valueEl = gauge.querySelector('[data-gauge-value]');
  const zoneEls = [...gauge.querySelectorAll('.gauge__zone[data-zone]')];
  const sections = [...document.querySelectorAll('[data-depth-from]')];
  const visible = matchMedia('(min-width: 75em)');
  let lastZone = -1;
  let ticking = false;

  const render = () => {
    ticking = false;
    if (!visible.matches) return;
    const mid = window.innerHeight / 2;
    let depth = 0;
    for (const s of sections) {
      const r = s.getBoundingClientRect();
      const from = Number(s.dataset.depthFrom);
      const to = Number(s.dataset.depthTo);
      if (r.top <= mid) {
        const p = Math.min(1, Math.max(0, (mid - r.top) / r.height));
        depth = from + (to - from) * p;
      }
    }
    // the very bottom of the page reaches the floor of the scale
    const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
    if (atEnd) depth = ZONES[ZONES.length - 1].to;
    gauge.style.setProperty('--depth', `${depthPercent(depth).toFixed(2)}%`);
    valueEl.textContent = formatDepth(depth);
    const z = zoneIndex(depth);
    if (z !== lastZone) {
      zoneEls.forEach((el, i) => el.classList.toggle('is-current', i === z));
      lastZone = z;
    }
  };
  const request = () => {
    if (!ticking) { ticking = true; requestAnimationFrame(render); }
  };
  window.addEventListener('scroll', request, { passive: true });
  window.addEventListener('resize', request, { passive: true });
  visible.addEventListener('change', request);
  render();
}

// ---------- Hero signature: marine snow + sonar (M3-C1) ----------
// Lazy chunk after load + idle, so it is never on the LCP path. Nothing is requested or drawn under
// reduced motion, without canvas 2D, with Save-Data, or when the hero is missing.
function initHeroSonar() {
  const hero = document.querySelector('.hero');
  if (!hero) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (navigator.connection && navigator.connection.saveData) return;
  if (!document.createElement('canvas').getContext) return;
  const go = () => import('./hero-sonar.js').then((m) => {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) m.startHeroSonar(hero);
  }).catch(() => { /* decorative: the static hero stays */ });
  // Start 2.5 s after load (then at the next idle moment): the loading phase stays free of animation work.
  // Lighthouse M3-C1: starting at the first idle moment cost mobile TBT 48 -> 374 ms (median of 5, interleaved),
  // because the frame loop ran inside the load window. The photo is complete on its own; the snow fades in after.
  // ?freeze (screenshots/tests) starts at once.
  const freeze = new URLSearchParams(location.search).has('freeze');
  const idle = () => setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(go, { timeout: 2000 }) : go()), freeze ? 0 : 2500);
  if (document.readyState === 'complete') idle(); else window.addEventListener('load', idle, { once: true });
}

initMenu();
initHeroAlt();
initSlider();
initGauge();
initFilters();
initCarousel();
initForms();
initHeroSonar();
