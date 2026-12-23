// Small progressive enhancements. Every feature works without this file:
// the menu links stay visible, the slider is a swipeable scroll-snap list, the gauge is a static scale.
import { ZONES, depthPercent, formatDepth, zoneIndex } from './depth.js';
import { initFilters } from './filters.js';
import { initCarousel } from './carousel.js';
import { onScrollStop } from './scroll-stop.js';
import { initForms } from './forms.js';
import { restoreMotion } from './motion.js';
import { initSink } from './sink.js';
import { initSway } from './sway.js';
import { initSound } from './sound-toggle.js';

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
  matchMedia('(min-width: 64em)').addEventListener('change', (e) => {
    if (e.matches) set(false);
  });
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
  // Where the track can really stop. On a computer several slides are in view, so the last ones share the track's end.
  const place = (s) => s.offsetLeft - slides[0].offsetLeft;
  const stops = () => slides.map((s) => Math.min(place(s), track.scrollWidth - track.clientWidth));
  let aim = null; // where a running scroll is going, so quick presses add up
  onScrollStop(track, () => {
    aim = null;
  });
  const go = (left) => {
    aim = left;
    track.scrollTo({ left, behavior: reduce.matches ? 'auto' : 'smooth' });
  };
  const step = (dir) => {
    const x = aim ?? track.scrollLeft;
    const ahead = stops().filter((s) => (s - x) * dir > 2);
    if (ahead.length) go(dir > 0 ? Math.min(...ahead) : Math.max(...ahead));
  };

  const update = (index) => {
    dots.forEach((d, i) => d.setAttribute('aria-current', String(i === index)));
    prev.disabled = index === 0;
    // the last slide may never reach the start edge: stop "next" when the track is at its end
    next.disabled = index === slides.length - 1 || track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
  };

  // The slide nearest the start edge is current (cheap: read on scroll end, rAF-throttled).
  let ticking = false;
  const measure = () => {
    ticking = false;
    const x = track.scrollLeft;
    let best = 0;
    slides.forEach((s, i) => {
      if (Math.abs(place(s) - x) < Math.abs(place(slides[best]) - x)) best = i;
    });
    if (track.scrollLeft + track.clientWidth >= track.scrollWidth - 2) best = Math.max(best, slides.length - 1);
    update(best);
  };
  track.addEventListener(
    'scroll',
    () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(measure);
      }
    },
    { passive: true },
  );

  prev.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  dots.forEach((d, i) => d.addEventListener('click', () => go(stops()[i])));
  track.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      step(1);
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      step(-1);
    }
  });
  measure();
}

// ---------- Depth gauge ----------
// One sonar ring from the marker when a new zone is reached. It stays where it was sent out, like a real ping.
// A new ring replaces the running one, so there is never more than one; at least RING_GAP ms apart (a pulse, not a
// flash: at most 2.5 a second), a fling through several zones ends with one ring at the last. None under reduced motion.
const RING_GAP = 400;
function gaugeRing(gauge) {
  const el = gauge.querySelector('.gauge__ring');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let last = -RING_GAP;
  let timer = 0;
  let run;
  return function ring() {
    if (!el || still.matches) return;
    clearTimeout(timer);
    const wait = last + RING_GAP - performance.now();
    if (wait > 0) {
      timer = setTimeout(ring, wait);
      return;
    }
    last = performance.now();
    run?.cancel();
    el.style.setProperty('--ring-at', gauge.style.getPropertyValue('--depth'));
    run = el.animate(
      [
        { transform: 'scale(0.2)', opacity: 0 },
        { opacity: 1, offset: 0.12 },
        { opacity: 0.85, offset: 0.7 },
        { transform: 'none', opacity: 0 },
      ],
      { duration: 1100, easing: 'cubic-bezier(0.25, 0.6, 0.4, 1)' },
    );
  };
}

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
  const ring = gaugeRing(gauge);
  let lastZone = -1;
  let ticking = false;
  // No ring at load: the browser puts a reloaded page (or Back, or a #link) back at its place around the load event,
  // and that zone is where the visitor already is, not one they reached.
  let armed = false;
  const arm = () =>
    setTimeout(() => {
      armed = true;
    }, 300);
  if (document.readyState === 'complete') arm();
  else addEventListener('load', arm, { once: true });

  const render = () => {
    ticking = false;
    if (!visible.matches) {
      lastZone = -1;
      return;
    }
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
      if (armed && lastZone !== -1) ring();
      lastZone = z;
    }
  };
  const request = () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(render);
    }
  };
  window.addEventListener('scroll', request, { passive: true });
  window.addEventListener('resize', request, { passive: true });
  visible.addEventListener('change', request);
  render();
}

// ---------- Hero: the dot submarine ----------
// three.js is a lazy chunk, off the loading path: it starts HERO_DELAY ms after load, or at once with the first
// scroll, pointer or touch. Nothing is requested under reduced motion or Save-Data: the still picture is the hero then
// (the head script made the same choice for the hero's height before first paint).
const HERO_DELAY = 500; // measured, Lighthouse mobile median of 3: 0 ms = 74, 500 ms = 98, 1500 ms = 98
function initHero() {
  const hero = document.querySelector('.hero');
  if (!hero || !document.documentElement.classList.contains('hero-scroll')) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)'); // may be switched on while the page loads
  let started = false;
  const early = ['scroll', 'pointermove', 'pointerdown', 'touchstart', 'keydown'];
  const go = () => {
    if (started || reduce.matches) return;
    started = true;
    early.forEach((n) => removeEventListener(n, go));
    import('./hero-dots.js')
      .then((m) => m.startHeroDots(hero))
      .catch(() => {
        /* decorative: the still picture stays */
      });
  };
  const loaded = () => {
    if (new URLSearchParams(location.search).has('freeze') || scrollY > 0) {
      go();
      return;
    } // tests; reload half way down
    early.forEach((n) => addEventListener(n, go, { passive: true }));
    setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(go, { timeout: 2000 }) : go()), HERO_DELAY);
  };
  if (document.readyState === 'complete') loaded();
  else addEventListener('load', loaded, { once: true });
}

// ---------- Dot seahorse: donate block and 404 ----------
// Same rules as the hero: never under reduced motion or Save-Data (the still picture stays), and nothing is requested
// before the page has loaded and gone idle. Then the chunk loads when the block comes within half a screen; on Home it
// shares the three.js chunk the hero already loaded.
function initDots() {
  const hosts = [...document.querySelectorAll('[data-dots]')];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  if (!hosts.length || reduce.matches || navigator.connection?.saveData) return;
  const freeze = new URLSearchParams(location.search).has('freeze');
  const watch = () => {
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (!e.isIntersecting || reduce.matches) return;
          io.unobserve(e.target);
          import('./dot-seahorse.js')
            .then((m) => m.startSeahorse(e.target))
            .catch(() => {
              /* decorative: the still picture stays */
            });
        }),
      { rootMargin: '50% 0px' },
    );
    hosts.forEach((h) => io.observe(h));
  };
  const loaded = () => {
    if (freeze) {
      watch();
      return;
    }
    setTimeout(
      () => (window.requestIdleCallback ? requestIdleCallback(watch, { timeout: 2000 }) : watch()),
      HERO_DELAY,
    );
  };
  if (document.readyState === 'complete') loaded();
  else addEventListener('load', loaded, { once: true });
}

// The header is fixed while the hero is pinned (CSS, .hero-scroll + the pin query). At the hero's end it is
// released: absolute at the place where it is at that moment, so it scrolls away with the hero. No per-frame work:
// one IntersectionObserver whose top edge is the header's bottom.
function initHeader() {
  const header = document.querySelector('.site-header--overlay');
  const hero = document.querySelector('.hero');
  const pin = hero?.querySelector('.hero__pin');
  if (!header || !pin || !document.documentElement.classList.contains('hero-scroll')) return;
  let io;
  // The header's dark bar (--cover, CSS) is fully on from the scroll position where the pinned block starts to move
  // up under the fixed header (from then on the logo dots, the title and the buttons pass under it), with 24 px to spare
  // for scrolling that runs ahead of the page's script, after a 48 px ramp. That position is read from the layout on load
  // and resize only; on scroll only scrollY is read. Unpinned heroes never slide under the header: from = Infinity.
  const RAMP = 48,
    LEAD = 24;
  let from = Infinity,
    last = -1;
  const cover = () => {
    const p = Math.min(1, Math.max(0, (scrollY - (from - LEAD - RAMP)) / RAMP));
    if (p === last) return;
    last = p;
    header.style.setProperty('--cover', p.toFixed(3));
    header.classList.toggle('is-covered', p > 0);
  };
  const watch = () => {
    header.style.setProperty(
      '--header-release',
      `${Math.round(hero.getBoundingClientRect().bottom + scrollY - header.offsetHeight)}px`,
    );
    io?.disconnect();
    io = new IntersectionObserver(
      ([e]) => header.classList.toggle('is-released', !e.isIntersecting && e.boundingClientRect.top < 0),
      { rootMargin: `-${header.offsetHeight}px 0px 0px 0px` },
    );
    io.observe(hero);
    from =
      getComputedStyle(pin).position === 'sticky'
        ? hero.getBoundingClientRect().top + scrollY + hero.offsetHeight - pin.offsetHeight
        : Infinity;
    cover();
  };
  watch();
  new ResizeObserver(watch).observe(hero);
  addEventListener('scroll', cover, { passive: true });
}

restoreMotion();
initSink();
initMenu();
initSound();
initHeader();
initSlider();
initGauge();
initFilters();
initCarousel();
initForms();
initHero();
initDots();
initSway();
