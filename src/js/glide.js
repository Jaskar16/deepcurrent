// DeepCurrent moodul 3: the rows of /ekspeditsioonid/ glide to their new places when a filter or the sorting changes (M3-G5).
// FLIP with the Web Animations API: the list changes at once (order, hidden rows, page height, count), then every row that
// stays is drawn from where it just was and moves to its new place; a row that comes back fades in; a row that leaves is gone
// at once. Only transform and opacity move, so nothing here can change the layout, the URL or what a screen reader gets.
// - A new change in the middle of a glide starts from where the rows are drawn at that moment.
// - A row that was off the screen comes in from the screen's edge, not from its old place far down the page.
// - While rows move the list clips them (.is-gliding), so none is drawn over the filters or the footer.
const TIMING = { duration: 280, easing: 'cubic-bezier(0.2, 0, 0, 1)' };
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
let running = [];

// every row at its place at once
export function stopGlide(list) {
  running.forEach((a) => a.cancel());
  running = [];
  list.classList.remove('is-gliding');
}

export function glide(list, change) {
  if (reduce.matches) {
    stopGlide(list);
    change();
    return;
  }
  const rows = [...list.children];
  const onScreen = (r) => r.height > 0 && r.bottom > 0 && r.top < innerHeight;
  const top0 = list.getBoundingClientRect().top;
  const before = new Map(
    rows.map((li) => {
      const r = li.getBoundingClientRect(); // height 0 = not shown
      return [li, { shown: r.height > 0, seen: onScreen(r), y: r.top - top0, opacity: getComputedStyle(li).opacity }];
    }),
  );
  stopGlide(list);
  change();

  const top1 = list.getBoundingClientRect().top;
  const moves = [];
  for (const li of rows) {
    const r = li.getBoundingClientRect(),
      was = before.get(li),
      seen = onScreen(r);
    if (!r.height || !(seen || was.seen)) continue; // gone, or off the screen before and after
    let dy = was.shown ? was.y - (r.top - top1) : 0;
    if (!was.seen) dy = Math.max(-r.bottom, Math.min(innerHeight - r.top, dy));
    const opacity = was.shown ? was.opacity : 0;
    if (Math.abs(dy) >= 1 || opacity < 1) moves.push([li, { transform: `translateY(${dy}px)`, opacity }]);
  }
  if (!moves.length) return;
  list.classList.add('is-gliding');
  const mine = (running = moves.map(([li, from]) => li.animate([from, { transform: 'none', opacity: 1 }], TIMING)));
  Promise.allSettled(mine.map((a) => a.finished)).then(() => {
    if (running === mine) stopGlide(list);
  });
}
