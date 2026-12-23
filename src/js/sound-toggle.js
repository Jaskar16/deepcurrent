// The sound switch in the header / in the open menu ("Lülita heli sisse" / "Lülita heli välja").
// Off by default. Until the visitor asks for sound there is no AudioContext and sound.js (the sound itself) is not loaded.
// iOS Safari lets a page make sound only from inside a tap, so the context is created and resumed right in the click
// handler and sound.js is loaded after that. "want" = what the visitor chose (remembered for the session);
// "on" = the sound is really running, and only that is what the button shows.
const KEY = 'dc-sound';
const OUT = 0.25,
  QUICK = 0.03; // fade-out time constants in seconds (a fade is done after about five of them)

export function initSound() {
  const button = document.querySelector('.sound-toggle');
  if (!button) return;
  if (!window.AudioContext) {
    button.remove();
    return;
  }
  const label = button.querySelector('[data-sound-label]');
  let want = false,
    on = false,
    asked = false, // clicked on, but sound.js is still loading: the next click cancels
    ctx = null,
    sea = null,
    timer = 0;

  const remember = () => {
    try {
      sessionStorage.setItem(KEY, want ? '1' : '0');
    } catch {
      /* storage blocked: not remembered */
    }
  };
  const recall = () => {
    try {
      want = sessionStorage.getItem(KEY) === '1';
    } catch {
      /* storage blocked: this page's own choice stays */
    }
  };

  // the button and the volume follow the real state (also when a phone call or the browser stops the sound)
  const update = () => {
    on = want && !!sea && ctx.state === 'running';
    label.textContent = on ? button.dataset.off : button.dataset.on;
    button.classList.toggle('is-on', on);
    if (on && !document.hidden) sea.fade(1);
  };
  const close = () => {
    clearTimeout(timer);
    ctx?.close().catch(() => {});
    ctx = sea = null;
    asked = false;
    update();
  };
  const start = () => {
    if (!want || document.hidden) return;
    clearTimeout(timer);
    if (!ctx) {
      const mine = (ctx = new AudioContext());
      mine.onstatechange = () => {
        if (mine === ctx) update();
      };
      import('./sound.js')
        .then((m) => {
          if (mine === ctx) {
            sea = m.createSea(mine);
            update();
          }
        })
        .catch(() => {
          if (mine === ctx) {
            want = false;
            close();
          }
        }); // not loaded: the button stays "off", a click tries again
    }
    ctx.resume().catch(() => {}); // blocked by the browser: the next click, tap or key tries again (below)
    update();
  };
  // fade out first, stop the context after it: nothing is computed while the sound is off
  const quiet = (tau) => {
    clearTimeout(timer);
    sea?.fade(0, tau);
    timer = setTimeout(() => ctx?.suspend().catch(() => {}), tau * 6000);
  };

  button.addEventListener('click', () => {
    want = !(on || (asked && !sea));
    asked = want;
    remember();
    if (want) start();
    else {
      quiet(OUT);
      update();
    }
  });
  // back in the tab: ask again what was chosen. A page from the back/forward cache comes through here before its pageshow,
  // and the sound may have been switched off on the page after it.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) quiet(QUICK);
    else {
      recall();
      start();
    }
  });

  // Sound chosen on an earlier page, but this page may not play before the visitor does something on it.
  const gesture = (e) => {
    if (want && !on && !button.contains(e.target)) start();
  };
  ['click', 'keydown', 'touchend'].forEach((n) =>
    document.addEventListener(n, gesture, { capture: true, passive: true }),
  );

  // Leaving: a link to another page fades the sound out while the next page loads; pagehide ends it for good, so a page kept
  // in the back/forward cache holds no sound. If the visitor is still here after 1.5 s, it comes back.
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href]');
    if (
      !on ||
      !a ||
      e.defaultPrevented ||
      e.button ||
      e.ctrlKey ||
      e.metaKey ||
      e.shiftKey ||
      !/^http/.test(a.protocol) ||
      a.pathname === location.pathname
    )
      return;
    sea.fade(0, QUICK);
    setTimeout(() => {
      if (sea) update();
    }, 1500);
  });
  addEventListener('pagehide', close);
  addEventListener('pageshow', (e) => {
    if (e.persisted) {
      recall();
      start();
    }
  });

  recall();
  update();
  button.classList.add('is-ready');
  if (want) {
    if (document.readyState === 'complete') start();
    else addEventListener('load', start, { once: true });
  }
}
