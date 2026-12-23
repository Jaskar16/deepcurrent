// DeepCurrent moodul 3: the depth pins sink. One module for the Home and "Vaata ka" cards (exp-card), the list rows
// (exp-row) and the detail page's ruler. A pin sinks once per page load from 0 m to its depth when its number comes
// into view; where the number carries [data-sink-num] it counts along with the pin.
// - The end state is in the HTML and CSS. The start state (pin at 0, number replaced by a drawn "0") applies only while
//   <html> has the class "sink", set before first paint by partials/sink-head.hbs. If this file never starts, that
//   script drops the class again and the page shows the end state.
// - The real number never leaves the HTML: the counting copy is a ::before with an empty text alternative.
// - Both parts read one clock (the pin's animation), and the number is the depth at the pin's place on the five-zone
//   scale, so a pin passing the 200 m tick reads 200.
import { depthAt, depthPercent, formatDepth } from './depth.js';

const TIMING = { duration: 1200, easing: 'cubic-bezier(0.35, 0.1, 0.25, 1)', fill: 'forwards' };
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const root = document.documentElement;

const isSunk = (el) => el.classList.contains('is-sunk');
const moverOf = (el) => el.querySelector('.depth-scale__sink');

function settle(el) {
  el.classList.add('is-sunk');
  moverOf(el)
    .getAnimations()
    .forEach((a) => a.cancel());
}

function sink(el) {
  if (isSunk(el)) return;
  if (reduce.matches) {
    settle(el);
    return;
  }
  const num = el.querySelector('[data-sink-num]');
  const end = depthPercent(Number(el.dataset.sink));
  const move = moverOf(el).animate({ transform: 'none' }, TIMING); // from the CSS start state to the pin's own place
  move.onfinish = () => settle(el);
  if (!num) return;
  const count = () => {
    if (isSunk(el)) return;
    num.dataset.now = formatDepth(depthAt(end * (move.effect.getComputedTiming().progress ?? 0)));
    requestAnimationFrame(count);
  };
  count();
}

// The list calls this on a filter or sort change: every pin goes to its place at once, none starts or re-runs after it.
export function settleSinks(scope) {
  scope.querySelectorAll('[data-sink]:not(.is-sunk)').forEach(settle);
}

export function initSink() {
  if (!root.classList.contains('sink')) return; // no start state on the page (too late, or the head script is missing)
  root.dataset.sinkReady = '';
  // what is watched = the number, or the scale where only the pin moves
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        sink(e.target.closest('[data-sink]'));
      }
    },
    { threshold: 0.9 },
  );
  document
    .querySelectorAll('[data-sink]')
    .forEach((el) => io.observe(el.querySelector('[data-sink-num]') ?? el.querySelector('.depth-scale')));
}
