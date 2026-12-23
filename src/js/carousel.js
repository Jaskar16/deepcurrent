// Detail page image carousel. Without JS it is a swipeable scroll-snap row of the images.
// With JS: "Eelmine pilt" / "Järgmine pilt" buttons, a "Pilt i / n" counter, thumbnails, arrow keys
// on the focused image row. Swipe stays native scrolling (scroll-snap). No autoplay.

import { onScrollStop } from './scroll-stop.js';

export function initCarousel() {
  const root = document.querySelector('[data-carousel]');
  if (!root) return;
  const track = root.querySelector('[data-carousel-track]');
  const slides = [...root.querySelectorAll('[data-carousel-slide]')];
  const prev = root.querySelector('[data-carousel-prev]');
  const next = root.querySelector('[data-carousel-next]');
  const count = root.querySelector('[data-carousel-count]');
  const thumbs = [...root.querySelectorAll('[data-carousel-thumb]')];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  root.querySelector('[data-carousel-controls]').hidden = false;
  let current = -1;
  let aim = null; // where a running scroll is going: the pictures it passes are neither marked nor announced

  // The counter is a live region: it changes only when the scrolling has ended
  const say = () => {
    const text = `Pilt ${current + 1} / ${slides.length}`;
    if (count.textContent !== text) count.textContent = text;
  };
  const update = (i) => {
    if (i === current) return;
    current = i;
    prev.disabled = i === 0;
    next.disabled = i === slides.length - 1;
    thumbs.forEach((t, k) => t.setAttribute('aria-current', String(k === i)));
    slides.forEach((s, k) => s.toggleAttribute('inert', k !== i));
  };

  const goTo = (i) => {
    const index = Math.max(0, Math.min(slides.length - 1, i));
    aim = index;
    track.scrollTo({
      left: slides[index].offsetLeft - slides[0].offsetLeft,
      behavior: reduce.matches ? 'auto' : 'smooth',
    });
    update(index);
  };

  const inView = () => Math.round(track.scrollLeft / track.clientWidth);
  let ticking = false;
  track.addEventListener(
    'scroll',
    () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        if (aim === null) update(inView());
      });
    },
    { passive: true },
  );
  onScrollStop(track, () => {
    aim = null;
    update(inView());
    say();
  });

  prev.addEventListener('click', () => goTo(current - 1));
  next.addEventListener('click', () => goTo(current + 1));
  thumbs.forEach((t, k) => t.addEventListener('click', () => goTo(k)));
  track.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      goTo(current + 1);
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goTo(current - 1);
    }
    if (e.key === 'Home') {
      e.preventDefault();
      goTo(0);
    }
    if (e.key === 'End') {
      e.preventDefault();
      goTo(slides.length - 1);
    }
  });
  update(0);
  say();
}
