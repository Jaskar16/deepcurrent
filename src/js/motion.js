// The one motion switch ("Peata liikumine" / "Jätka liikumist"), WCAG 2.2.2.
// State = class "motion-paused" on <html>, remembered for the session; every change sends the event
// "dc:motion" on document ({ detail: { paused } }), so any moving part of the site can follow the same switch.
const KEY = 'dc-motion-paused';
const root = document.documentElement;

export const isPaused = () => root.classList.contains('motion-paused');

export function restoreMotion() {
  try {
    if (sessionStorage.getItem(KEY) === '1') root.classList.add('motion-paused');
  } catch {
    /* storage blocked: not remembered */
  }
}

function setPaused(paused) {
  root.classList.toggle('motion-paused', paused);
  try {
    sessionStorage.setItem(KEY, paused ? '1' : '0');
  } catch {
    /* storage blocked */
  }
  document.dispatchEvent(new CustomEvent('dc:motion', { detail: { paused } }));
}

// signal (AbortSignal, optional) takes the listeners off again when the effect behind the button stops
export function initMotionButton(button, signal) {
  const label = button.querySelector('[data-motion-label]');
  const show = () => {
    label.textContent = isPaused() ? button.dataset.resume : button.dataset.pause;
  };
  button.addEventListener('click', () => setPaused(!isPaused()), { signal });
  document.addEventListener('dc:motion', show, { signal });
  show();
}
