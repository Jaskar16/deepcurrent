// DeepCurrent moodul 3 (M3-G7): one sonar ring behind the success message of a form, "the signal went through".
// It is decoration only: the message is already shown and has the focus when this is called, the ring is aria-hidden, takes
// no space and no clicks, and removes itself. It starts when the message is on the screen; never under reduced motion.
// A block that is still hidden gets no ring: module 4 keeps the block hidden while it sends the form for real (m4.js).
const RING = '<path d="M16 5.75a28 28 0 0 0 0 48.5"/><path d="M44 5.75a28 28 0 0 1 0 48.5"/>'; // the two arcs of the logo and the gauge

export function successRing(block) {
  if (block.hidden || !block.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const io = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    io.disconnect();
    const ring = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    ring.setAttribute('viewBox', '0 0 60 60');
    ring.setAttribute('class', 'form-success__ring');
    ring.setAttribute('aria-hidden', 'true');
    ring.setAttribute('focusable', 'false');
    ring.innerHTML = RING;
    block.append(ring);
    const run = ring.animate(
      [
        { transform: 'scale(0.08)', opacity: 0 },
        { opacity: 1, offset: 0.12 },
        { opacity: 0.8, offset: 0.6 },
        { transform: 'none', opacity: 0 },
      ],
      { duration: 1200, easing: 'cubic-bezier(0.25, 0.6, 0.4, 1)' },
    );
    run.onfinish = () => ring.remove();
  });
  io.observe(block);
}
