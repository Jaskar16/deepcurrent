// DeepCurrent moodul 3 (M3-G6): the "Meist" mascot sways as if in water. Only the picture moves; the speech bubble and its
// words stay still. It turns around its chest, so the snout keeps pointing at the bubble's tail and the tail end swings most.
// - It runs for longer than 5 s, so it follows the site's motion switch (motion.js), and it moves only while a switch is on
//   the page: without the dots (Save-Data, no WebGL, watchdog) the buttons are hidden, and the mascot stays still too.
// - Paused off screen and in a hidden tab; never under reduced motion. The loop starts and ends in the resting pose.
import { isPaused } from './motion.js';

const LOOP = 8000; // ms
const TURN = 2.2; // degrees to each side
const RISE = 1.6; // % of the picture's height

export function initSway() {
  const box = document.querySelector('.mascot--hello .mascot__img');
  if (!box || !box.animate) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const switches = [...document.querySelectorAll('[data-pause]')];
  let run;
  let seen = false;

  const sync = () => {
    if (reduce.matches) {
      run?.cancel();
      run = undefined;
      return;
    }
    const move = seen && !isPaused() && switches.some((b) => !b.hidden);
    if (!move) {
      run?.pause();
      return;
    }
    run ??= box.animate(
      Array.from({ length: 33 }, (_, i) => {
        const a = (i / 32) * Math.PI * 2;
        return {
          transform: `translateY(${((-RISE * (1 - Math.cos(a))) / 2).toFixed(3)}%) rotate(${(-TURN * Math.sin(a)).toFixed(3)}deg)`,
        };
      }),
      { duration: LOOP, iterations: Infinity },
    );
    run.play();
  };

  new IntersectionObserver(([e]) => {
    seen = e.isIntersecting;
    sync();
  }).observe(box);
  const hidden = new MutationObserver(sync);
  switches.forEach((b) => hidden.observe(b, { attributes: true, attributeFilter: ['hidden'] }));
  document.addEventListener('dc:motion', sync);
  reduce.addEventListener('change', sync);
}
