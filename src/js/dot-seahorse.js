// The dot seahorse of the donate block and the 404 page. Lazy chunk, loaded by main.js
// when its block comes near the screen; never under reduced motion or Save-Data (the still picture stays then).
// - The dots are the hero's seahorse (hero-shapes.js `seahorse()`), drawn on the page's one shared canvas (dots-gl.js).
// - Donate: it breathes, turns a little and drifts in the current. 404 ("lost"): it also drifts apart in the flow field
//   and comes back together, in a slow loop. Mouse, pen and finger push the dots away and they spring back (passive
//   touch, so the page still scrolls).
// - No frames off screen, in a hidden tab or when paused (the site's one motion switch, motion.js).
// - Watchdog: under 25 fps for two 2-second windows -> the still picture comes back.
// - Test hooks: ?freeze (one frame, &sea-t=seconds, &sea-push=x,y in stage px), &bare (no edge fade, for the still);
//   window.__sea = counters for the frame checks.
import {
  Scene,
  Camera,
  Points,
  BufferGeometry,
  BufferAttribute,
  ShaderMaterial,
  CustomBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Vector2,
  Vector3,
  Vector4,
  Matrix3,
  Matrix4,
  Euler,
} from 'three';
import { seahorse, random } from './hero-shapes.js';
import { isPaused, initMotionButton } from './motion.js';
import { joinGl, claimGl, ownsGl, leaveGl, NOISE, PUSH, CALM, PLACE, FRAG, breathe } from './dots-gl.js';

const COUNT = { phone: 3000, wide: 6000 };
// The still picture's frame, in units of the seahorse's height. Same numbers in tools/hero-still.mjs.
const SEA_FRAME = { w: 0.8, h: 1.12 };
const BODY_PHONE = 2.2; // rerun tools/hero-still.mjs in donate mode after a change
const LOOP = 16; // s, the 404's drift apart and back

const VERT = /* glsl */ `
  attribute vec4 aC; attribute float aS; attribute vec3 aRnd;
  uniform vec2 uView; uniform vec3 uSea; // centre x, y, height (px)
  uniform mat3 uRot; uniform float uTime; uniform float uDpr; uniform float uDot; uniform float uApart; uniform float uFade; uniform float uBody;
  varying vec4 vC;
  ${NOISE} ${PUSH} ${CALM} ${PLACE}
  void main() {
    vec3 w = uRot * position; vec3 m = uRot * normal;
    float kw = 3.0 / (3.0 - w.z);
    float grow = 1.0 + 0.014 * sin(uTime * 1.25); // breathing
    vec2 q = uSea.xy + vec2(w.x, -w.y) * uSea.z * kw * grow;
    float rim = 1.0 - abs(m.z);
    float a = aC.a * (m.z > -0.02 ? 0.34 + 0.4 * max(0.0, m.y * 0.7 + m.x * 0.4) + 0.75 * rim * rim + step(0.95, aC.a) * 0.45 : 0.12);
    if (aC.a < 0.95) a *= uBody; // the donate block on phones: a brighter body, the outline stays as it is (see layout)
    // lost in the current: each dot is carried through the hero's flow field and drifts outwards, then comes back
    if (uApart > 0.001) {
      vec2 u = (q - uSea.xy) / uSea.z;
      float ph = uTime * 0.12 + aRnd.z * 0.6;
      for (int i = 0; i < 4; i++) u += curl(u * 2.4 + aRnd.xy * 0.4, ph + float(i) * 0.35) * uApart * (0.035 + 0.04 * aRnd.x);
      u += normalize(u + vec2(0.0001)) * uApart * (0.04 + 0.12 * aRnd.y);
      q = uSea.xy + u * uSea.z;
      a *= 1.0 - 0.3 * uApart;
    }
    q += current(aRnd.xy * 40.0, uTime * 1.6) * uSea.z * 0.004;
    q += pushed(q, aRnd.z);
    vec2 e = min(q, uView - q); // dots fade near the canvas edge instead of being cut off
    vC = vec4(aC.rgb, min(1.0, a) * mix(1.0, smoothstep(0.0, 10.0, min(e.x, e.y)), uFade) * calm(q));
    float size = uDot * aS * kw * (0.82 + 0.36 * aRnd.y) * uDpr;
    vC.a *= min(1.0, size * size / 1.21); // smaller than a device pixel: dimmer instead of flickering
    gl_PointSize = max(size, 1.1) + 0.9;
    gl_Position = vC.a < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : place(q, uView);
  }`;

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (x, a, b) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
// 404 loop: together 0-5 s, drifting apart 5-8.5 s, apart until 10.5 s, back together by 14 s
const apartAt = (t) => {
  const p = t % LOOP;
  return smooth(p, 5, 8.5) * (1 - smooth(p, 10.5, 14));
};

export async function startSeahorse(host) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const params = new URLSearchParams(location.search);
  const freeze = params.has('freeze');
  const bare = params.has('bare');
  const lost = host.dataset.dots === 'lost';
  const stage = host.querySelector('.dots__stage');
  const still = stage.querySelector('.dots__still');
  const area = host.closest('section, main') || host; // the pointer works over the whole block, not only the seahorse
  const button = area.querySelector('.dots__motion'); // outside the aria-hidden stage, beside the block's own button
  const kind = matchMedia('(max-width: 47.99em), (max-height: 31.99em) and (pointer: coarse)').matches
    ? 'phone'
    : 'wide';
  const N = COUNT[kind];
  const stats = { state: 'loading', frames: 0, count: N, jsMs: 0, dpr: 1, apart: 0 };
  window.__sea = stats;

  const owner = { release: () => owner.onRelease?.(), lost: () => owner.onLost?.() };
  const gl = joinGl(owner, { freeze });
  if (!gl) {
    stats.state = 'no-webgl';
    return;
  }
  const { canvas, context, renderer } = gl;
  let broken = false;

  // ---------- the dots ----------
  // Reduced motion switched on while this file, the dots or the shaders load: the still picture stays
  const isReduced = () => {
    if (!reduce.matches) return false;
    leaveGl(owner);
    stats.state = 'reduced-motion';
    return true;
  };
  const o = await seahorse(N);
  await breathe();
  if (isReduced()) return;
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(o.p, 3));
  geo.setAttribute('normal', new BufferAttribute(o.n, 3));
  geo.setAttribute('aC', new BufferAttribute(o.c, 4, true));
  geo.setAttribute('aS', new BufferAttribute(o.s, 1));
  const R = random(51);
  const rnd = new Float32Array(N * 3);
  for (let i = 0; i < rnd.length; i++) rnd[i] = R();
  geo.setAttribute('aRnd', new BufferAttribute(rnd, 3));
  const u = {
    uView: { value: new Vector2() },
    uSea: { value: new Vector3() },
    uRot: { value: new Matrix3() },
    uTime: { value: 0 },
    uDpr: { value: 1 },
    uDot: { value: 1 },
    uApart: { value: 0 },
    uBody: { value: 1 },
    uFade: { value: bare ? 0 : 1 },
    uPush: { value: [0, 1, 2, 3].map(() => new Vector4(-9999, -9999, 0, 1)) },
    uText: { value: new Vector4(-1e4, -1e4, -1e4, -1e4) }, // the pause button's box when it sits over the stage (layout)
    uTop: { value: -1e4 },
  };
  const material = new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: u,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  });
  const points = new Points(geo, material);
  points.frustumCulled = false;
  const scene = new Scene();
  scene.add(points);
  const camera = new Camera();

  // ---------- layout: the seahorse sits where the still picture shows it (object-fit: contain, centred) ----------
  const narrow = matchMedia('(max-width: 47.99em)'); // where the page shows the phone's still picture
  let H = 100;
  const layout = () => {
    const box = stage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, bare ? 3 : 2);
    if (ownsGl(owner)) {
      renderer.setPixelRatio(dpr);
      renderer.setSize(box.width, box.height, false);
    }
    stats.dpr = dpr;
    u.uDpr.value = dpr;
    u.uView.value.set(box.width, box.height);
    H = Math.min(box.width / SEA_FRAME.w, box.height / SEA_FRAME.h);
    u.uSea.value.set(box.width / 2, box.height / 2, H);
    u.uDot.value = H * 0.003 * Math.sqrt(24000 / N);
    // On phones the seahorse is only 110 px tall and its shaded body looks dark, so it is drawn more opaque. The still picture is
    // drawn with this value too (13-dot-seahorse-donate-phone*), so the swap to the canvas shows no jump.
    u.uBody.value = !lost && narrow.matches ? BODY_PHONE : 1;
    // a pause button over the stage (donate block, desktop): the dots near it fade out, so it never sits on them
    const b = button && !button.hidden ? button.getBoundingClientRect() : null;
    const over = b && b.right > box.left && b.left < box.right && b.bottom > box.top && b.top < box.bottom;
    if (over)
      u.uText.value.set(b.left - box.left - 6, b.top - box.top - 6, b.right - box.left + 6, b.bottom - box.top + 6);
    else u.uText.value.set(-1e4, -1e4, -1e4, -1e4);
  };

  // ---------- one frame ----------
  let time = Number(params.get('sea-t')) || 0;
  const euler = new Euler(0, 0, 0, 'ZXY');
  const m4 = new Matrix4();
  const draw = () => {
    u.uTime.value = time;
    euler.set(0.05 * Math.sin(time * 0.5), 0.26 * Math.sin(time * 0.45 + 0.6), 0.025 * Math.sin(time * 0.6));
    u.uRot.value.setFromMatrix4(m4.makeRotationFromEuler(euler));
    u.uApart.value = lost ? apartAt(time) : 0;
    stats.apart = u.uApart.value;
    renderer.render(scene, camera);
    stats.frames += 1;
  };

  // ---------- pointer: same spring as the hero's, four pushers following each other ----------
  const pointer = { x: 0, y: 0, on: false, until: 0, s: 0, v: 0, trail: [0, 1, 2, 3].map(() => [0, 0]) };
  const stepPointer = (dt, now) => {
    const active = pointer.on || now < pointer.until;
    pointer.v += (((active ? 1 : 0) - pointer.s) * (active ? 150 : 46) - pointer.v * (active ? 20 : 7.5)) * dt;
    pointer.s = clamp(pointer.s + pointer.v * dt, -0.16, 1.05);
    stats.push = pointer.s;
    const r = stage.getBoundingClientRect();
    let tx = pointer.x - r.left;
    let ty = pointer.y - r.top;
    const reach = Math.max(36, H * 0.32);
    pointer.trail.forEach((p, i) => {
      const f = 1 - Math.exp(-dt * (i ? 9 : 22));
      p[0] += (tx - p[0]) * f;
      p[1] += (ty - p[1]) * f;
      u.uPush.value[i].set(p[0], p[1], pointer.s * (i ? 0.34 : 0.8), reach * (1 - i * 0.12));
      [tx, ty] = p;
    });
  };

  const take = (cls) => {
    if (!claimGl(owner)) return;
    canvas.className = cls;
    stage.append(canvas);
    layout();
  };

  // ---------- frozen frame for tests and for the still ----------
  if (freeze) {
    owner.onRelease = () => {};
    const show = () => {
      take('dots__canvas is-on is-instant');
      layout();
      const at = (params.get('sea-push') || '').split(',').map(Number);
      if (at.length === 2) {
        const r = stage.getBoundingClientRect();
        Object.assign(pointer, {
          x: at[0] + r.left,
          y: at[1] + r.top,
          s: 1,
          on: true,
          trail: pointer.trail.map(() => [...at]),
        });
        stepPointer(0.0001, 0);
      }
      draw();
      still.classList.add('is-replaced');
    };
    if (button) {
      initMotionButton(button);
      button.hidden = bare;
    }
    stats.state = 'frozen';
    stats.freezeAt = (t) => {
      time = t;
      show();
    };
    host.dataset.dots = `${host.dataset.dots} frozen`;
    new IntersectionObserver(([e]) => {
      if (e.isIntersecting) show();
    }).observe(stage);
    return;
  }

  // ---------- run ----------
  let raf = 0;
  let last = 0;
  let seen = false;
  let alive = true;
  let clock = 0;
  let warm = 0;
  let windowMs = 0;
  let windowFrames = 0;
  let slowWindows = 0;
  const listeners = new AbortController(); // takes the page's listeners (document, window) off when the effect stops
  const { signal } = listeners;
  let observer;
  let resize;
  const stop = (state) => {
    if (!alive) return;
    alive = false;
    listeners.abort();
    stats.state = state;
    cancelAnimationFrame(raf);
    observer?.disconnect();
    resize?.disconnect();
    still.classList.remove('is-replaced');
    if (ownsGl(owner)) canvas.classList.remove('is-on');
    if (button) button.hidden = true;
    leaveGl(owner);
    setTimeout(() => {
      geo.dispose();
      material.dispose();
    }, 400);
  };
  const watch = (ms) => {
    warm += ms;
    if (warm < 2000) return;
    windowMs += ms;
    windowFrames += 1;
    if (windowMs < 2000) return;
    const fps = (windowFrames * 1000) / windowMs;
    windowMs = 0;
    windowFrames = 0;
    slowWindows = fps < 25 ? slowWindows + 1 : 0;
    if (slowWindows >= 2) stop('too-slow');
  };
  const frame = (now) => {
    raf = 0;
    if (!alive) return;
    const t0 = performance.now();
    const gap = last ? now - last : 16;
    const dt = Math.min(gap / 1000, 0.05);
    last = now;
    if (params.has('sea-slow')) while (performance.now() - t0 < 60); // test hook for the watchdog
    time += dt * clock;
    stepPointer(dt, now);
    watch(gap);
    if (!alive) return;
    draw();
    stats.jsMs += performance.now() - t0;
    ask();
  };
  const ask = () => {
    if (!raf && alive && seen && !document.hidden && !isPaused() && ownsGl(owner)) raf = requestAnimationFrame(frame);
  };
  const sleep = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };
  const wake = () => {
    last = 0;
    windowMs = 0;
    windowFrames = 0;
    ask();
  };
  owner.onRelease = sleep;
  owner.onLost = () => stop('context-lost');

  renderer.debug.onShaderError = () => {
    broken = true;
  };
  if (context.getExtension('KHR_parallel_shader_compile')) await renderer.compileAsync(scene, camera);
  if (isReduced()) return;
  if (broken || context.isContextLost()) {
    leaveGl(owner);
    stats.state = 'no-webgl';
    return;
  }
  if (button) {
    initMotionButton(button, signal);
    button.hidden = false;
  }
  layout();
  stats.state = 'running';
  host.dataset.dotsState = 'running';

  // On screen: take the canvas (the hero lets go of it), draw the first frame in the still's pose, fade it in.
  const show = () => {
    const first = !still.classList.contains('is-replaced');
    take(first ? 'dots__canvas' : 'dots__canvas is-on');
    draw();
    if (broken) {
      stop('no-webgl');
      return;
    }
    if (first) {
      requestAnimationFrame(() => {
        canvas.classList.add('is-on');
        setTimeout(() => {
          if (alive && ownsGl(owner)) {
            still.classList.add('is-replaced');
            clock = 1;
          }
        }, 320);
      });
    }
  };
  observer = new IntersectionObserver(([e]) => {
    seen = e.isIntersecting;
    if (!seen) {
      sleep();
      return;
    }
    if (!ownsGl(owner)) show();
    wake();
  });
  observer.observe(stage);
  resize = new ResizeObserver(() => {
    if (alive) {
      layout();
      if (ownsGl(owner) && isPaused()) draw();
      ask();
    }
  });
  resize.observe(stage);
  document.addEventListener('visibilitychange', () => (document.hidden ? sleep() : wake()), { signal });
  document.addEventListener(
    'dc:motion',
    () => {
      pointer.on = false;
      if (alive) {
        layout();
        wake();
      }
    },
    { signal },
  );
  reduce.addEventListener(
    'change',
    (e) => {
      if (e.matches) stop('reduced-motion');
    },
    { signal },
  );

  const at = (x, y) => {
    if (isPaused()) return;
    if (!pointer.on && Math.abs(pointer.s) < 0.05) {
      const r = stage.getBoundingClientRect();
      pointer.trail.forEach((p) => {
        p[0] = x - r.left;
        p[1] = y - r.top;
      });
    }
    pointer.x = x;
    pointer.y = y;
    pointer.on = true;
    ask();
  };
  area.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'touch') at(e.clientX, e.clientY);
    },
    { passive: true },
  );
  area.addEventListener(
    'pointerleave',
    (e) => {
      if (e.pointerType !== 'touch') pointer.on = false;
    },
    { passive: true },
  );
  const touch = (e) => at(e.touches[0].clientX, e.touches[0].clientY);
  const lift = () => {
    pointer.on = false;
    pointer.until = performance.now() + 260;
  };
  area.addEventListener('touchstart', touch, { passive: true });
  area.addEventListener('touchmove', touch, { passive: true });
  area.addEventListener('touchend', lift, { passive: true });
  area.addEventListener('touchcancel', lift, { passive: true });
}
