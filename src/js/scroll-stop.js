// Calls fn when a sideways track has stopped scrolling. Browsers without "scrollend" (Safari before 26.2): 150 ms after
// the last scroll event.
export function onScrollStop(track, fn) {
  if ('onscrollend' in window) {
    track.addEventListener('scrollend', fn);
    return;
  }
  let timer = 0;
  track.addEventListener(
    'scroll',
    () => {
      clearTimeout(timer);
      timer = setTimeout(fn, 150);
    },
    { passive: true },
  );
}
