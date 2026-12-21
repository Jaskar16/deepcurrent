// DeepCurrent moodul 3 (M3-C1): the hero signature. Marine snow + the logo's sonar.
// Loaded as a lazy chunk by main.js after load + idle, never under reduced motion or without canvas.
// The hero is complete without it: the canvas is decorative (aria-hidden), absolutely positioned (no CLS).
//
// - Marine snow: slow drifting particles in 3 depth layers (size, opacity, speed by layer).
// - Sonar: every few seconds the logo's three arcs (annular sectors, ±60°, turquoise-500 #2BC4B8, the
//   radius and thickness ratios of brand/logo/deepcurrent-sonar-arcs-on-dark.svg) leave the submersible's
//   bow and travel outward; particles the outer ring passes over light up turquoise and fade.
// - Fine pointer only: particles drift away from the cursor, layers shift a little (parallax).
// - Caps: particle count by hero area (1 per 4 500 px²), max 120 on touch, 400 otherwise; DPR max 1.5.
// - Paused when the hero is offscreen (IntersectionObserver) or the tab is hidden.
// - Watchdog: after a 2 s warm-up, two 2-second windows in a row under 30 fps remove the effect.
// - Test hooks: ?freeze draws ONE deterministic frame (seeded random, pulse at a fixed phase, no loop);
//   ?freeze=0.05 .. 0.95 sets the pulse phase; ?sonar-slow adds 60 ms of busy work per frame (watchdog proof).
//   window.__sonar = { frames, state } for the tests (frames = frames drawn).

const TURQ = [43, 196, 184]; // turquoise-500
const SNOW = [214, 236, 236]; // mist, slightly cooler than mist-100 so it reads as light in water
const ARC_MID = [0.243, 0.585, 1]; // logo: arc mid-radii 5.8 / 14.0 / 23.85 relative to the outer arc
const ARC_THICK = [0.159, 0.193, 0.226]; // logo: arc thickness 3.79 / 4.60 / 5.40 relative to the outer mid-radius
const SPREAD = Math.PI / 3; // ±60°, as in the logo
const PERIOD = 5.5; // s between pings
const TRAVEL = 3.4; // s a ping travels
const FIRST = 0.9; // s to the first ping

// Sonar origin in the photo's own coordinates (0..1), read off 01-hero-station: the submersible's bow lights.
// The phone crop (4:5, same 887 px height, cut around the station) has no submersible: there the ping comes in
// from just past the left edge, at the sub's height, where the sub is out of frame. Arcs point right, as in the logo.
const ORIGIN_WIDE = { x: 0.478, y: 0.368, dir: 14 }; // dir in degrees, 0 = right, + = down
const ORIGIN_TALL = { x: -0.06, y: 0.368, dir: 0 };

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sprite(rgb, size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, `rgba(${rgb},1)`);
  g.addColorStop(0.35, `rgba(${rgb},0.75)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  x.fillStyle = g;
  x.fillRect(0, 0, size, size);
  return c;
}

// Give the main thread back between the setup steps, so the start is several short tasks, not one long one
// (Lighthouse M3-C1 first run: one 274 ms simulated long task, mobile TBT 62 -> 217 ms).
const yieldTask = () => new Promise((r) => (window.scheduler && scheduler.yield ? scheduler.yield().then(r) : setTimeout(r, 0)));

export async function startHeroSonar(hero) {
  const params = new URLSearchParams(location.search);
  const freeze = params.has('freeze');
  const freezePhase = Math.min(0.95, Math.max(0.05, parseFloat(params.get('freeze')) || 0.42));
  const slow = params.has('sonar-slow');
  const rand = freeze ? mulberry32(20261221) : Math.random;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const img = hero.querySelector('.hero__media img');
  const shields = [...hero.querySelectorAll('.hero__title, .hero__lead, .hero__actions > *')]; // the buttons, not their full-width row

  const canvas = document.createElement('canvas');
  canvas.className = 'hero__sonar';
  canvas.setAttribute('aria-hidden', 'true');
  hero.querySelector('.hero__media').after(canvas);
  await yieldTask();
  const ctx = canvas.getContext('2d');
  await yieldTask();
  const dotSnow = sprite(SNOW.join(','), 32);
  const dotTurq = sprite(TURQ.join(','), 32);
  await yieldTask();

  const stats = { frames: 0, state: 'running' };
  window.__sonar = stats;
  hero.dataset.sonar = 'running';

  let W = 0, H = 0, dpr = 1, parts = [], origin = { x: 0, y: 0, a: 0, rMax: 0 }, rects = [], arcFill = null;
  const pointer = { x: -1e4, y: -1e4, px: 0, py: 0, tx: 0, ty: 0 };

  function layout() {
    const r = hero.getBoundingClientRect();
    W = Math.round(r.width); H = Math.round(r.height);
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // sonar origin: map the photo point through object-fit: cover (centred)
    const ir = img.getBoundingClientRect();
    const nw = img.naturalWidth || 1577, nh = img.naturalHeight || 887;
    const tall = nw / nh < 1;
    const o = tall ? ORIGIN_TALL : ORIGIN_WIDE;
    const s = Math.max(ir.width / nw, ir.height / nh);
    const ox = ir.left - r.left + (ir.width - nw * s) / 2 + o.x * nw * s;
    const oy = ir.top - r.top + (ir.height - nh * s) / 2 + o.y * nh * s;
    origin = { x: ox, y: oy, a: (o.dir * Math.PI) / 180, r0: 18, rMax: tall ? ir.width * 0.85 : Math.max(W - ox, ir.height) * 0.95 };

    // text boxes the effect keeps (almost) clear of, padded 12 px
    // (one box around the title, lead and buttons: they form one column, and a single hole keeps the clip simple)
    const bs = shields.map((el) => el.getBoundingClientRect());
    rects = bs.length ? [{
      x0: Math.min(...bs.map((b) => b.left)) - r.left - 12, y0: Math.min(...bs.map((b) => b.top)) - r.top - 12,
      x1: Math.max(...bs.map((b) => b.right)) - r.left + 12, y1: Math.max(...bs.map((b) => b.bottom)) - r.top + 12,
    }] : [];

    // arcs fade out under the overlaid header (logo, menu), soft, so they never sit behind its text
    const hd = document.querySelector('.site-header');
    const hb = hd ? Math.max(0, hd.getBoundingClientRect().bottom - r.top) : 0;
    // and, where the text sits below the photo (phones, tablets), soft before the headline too
    const tb = rects[0] && rects[0].x1 > origin.x ? rects[0].y0 : H + 200;
    arcFill = ctx.createLinearGradient(0, 0, 0, H);
    const stop = (y, a) => arcFill.addColorStop(Math.min(1, Math.max(0, y / H)), `rgba(${TURQ},${a})`);
    stop(hb - 16, 0); stop(hb + 40, 1); stop(tb - 70, 1); stop(tb, 0);

    const n = Math.min(fine ? 400 : 120, Math.max(40, Math.round((W * H) / 4500)));
    parts = Array.from({ length: n }, (_, i) => {
      const layer = i % 3; // 0 far, 1 mid, 2 near
      return {
        x: rand() * W, y: rand() * H,
        layer,
        size: [1.6, 2.6, 4.2][layer] * (0.75 + rand() * 0.5),
        alpha: [0.22, 0.34, 0.5][layer] * (0.7 + rand() * 0.6),
        vy: [4, 7, 11][layer] * (0.6 + rand() * 0.8), // px/s, marine snow sinks
        vx: (rand() - 0.5) * 3,
        wob: rand() * Math.PI * 2,
        glow: 0, dx: 0, dy: 0,
      };
    });
    stats.count = n; stats.dpr = dpr; stats.fine = fine;
  }

  // soft text shield: 1 outside the padded boxes, 0.12 inside, linear over 40 px
  function shield(x, y) {
    let f = 1;
    for (const q of rects) {
      const dx = Math.max(q.x0 - x, 0, x - q.x1), dy = Math.max(q.y0 - y, 0, y - q.y1);
      const d = Math.hypot(dx, dy);
      if (d < 40) f = Math.min(f, 0.12 + 0.88 * (d / 40));
    }
    return f;
  }

  function ping(t) {
    // returns the current ping as { p: 0..1 progress, r: outer mid-radius } or null between pings
    if (t < FIRST) return null;
    const k = (t - FIRST) % PERIOD;
    if (k > TRAVEL) return null;
    const p = k / TRAVEL;
    const eased = 1 - Math.pow(1 - p, 2.2);
    return { p, r: origin.r0 + eased * (origin.rMax - origin.r0) };
  }

  function drawArcs(pg) {
    const fade = Math.pow(1 - pg.p, 1.4);
    ctx.save();
    // never over the text: cut the padded text boxes out of the drawing area
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    for (const q of rects) ctx.rect(q.x0, q.y0, q.x1 - q.x0, q.y1 - q.y0);
    ctx.clip('evenodd'); // the box is a hole
    ctx.fillStyle = arcFill;
    for (let i = 0; i < 3; i++) {
      const mid = pg.r * ARC_MID[i];
      const th = Math.min(pg.r * ARC_THICK[i], 5 + i * 2); // logo proportions while small, capped as it travels
      if (mid - th / 2 <= 0) continue;
      ctx.globalAlpha = fade * (0.7 + 0.12 * i);
      ctx.beginPath();
      ctx.arc(origin.x, origin.y, mid + th / 2, origin.a - SPREAD, origin.a + SPREAD);
      ctx.arc(origin.x, origin.y, mid - th / 2, origin.a + SPREAD, origin.a - SPREAD, true);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  let t0 = performance.now(), last = t0, raf = 0, running = false, onScreen = true;
  let winStart = 0, winFrames = 0, badWindows = 0;

  function frame(now, dtOverride) {
    const dt = dtOverride ?? Math.min(0.05, (now - last) / 1000);
    last = now;
    const t = (now - t0) / 1000;
    const cost0 = performance.now();
    if (slow) { const until = performance.now() + 60; while (performance.now() < until) { /* test hook: forced low fps */ } }

    ctx.clearRect(0, 0, W, H);
    pointer.px += (pointer.tx - pointer.px) * Math.min(1, dt * 3);
    pointer.py += (pointer.ty - pointer.py) * Math.min(1, dt * 3);
    const pg = ping(t);
    const band = 18;

    for (const q of parts) {
      q.y += q.vy * dt;
      q.x += (q.vx + Math.sin(t * 0.6 + q.wob) * 2.2) * dt;
      if (q.y > H + 6) { q.y = -6; q.x = rand() * W; }
      if (q.x < -6) q.x = W + 6; else if (q.x > W + 6) q.x = -6;

      // pointer: drift away within 130 px, eased back
      let ex = 0, ey = 0;
      if (fine) {
        const ddx = q.x - pointer.x, ddy = q.y - pointer.y, d = Math.hypot(ddx, ddy);
        if (d < 130 && d > 0.1) { const f = (1 - d / 130) * 26; ex = (ddx / d) * f; ey = (ddy / d) * f; }
      }
      q.dx += (ex - q.dx) * Math.min(1, dt * 4);
      q.dy += (ey - q.dy) * Math.min(1, dt * 4);
      const par = (q.layer + 1) * 6;
      const x = q.x + q.dx + pointer.px * par;
      const y = q.y + q.dy + pointer.py * par;

      // the ping's outer ring lights up the snow it passes
      if (pg) {
        const ddx = x - origin.x, ddy = y - origin.y;
        const d = Math.hypot(ddx, ddy);
        if (Math.abs(d - pg.r) < band) {
          let da = Math.atan2(ddy, ddx) - origin.a;
          da = Math.atan2(Math.sin(da), Math.cos(da));
          if (Math.abs(da) < SPREAD) q.glow = Math.max(q.glow, 1 - pg.p * 0.5);
        }
      }
      q.glow *= Math.exp(-dt / 0.55);

      const sh = shield(x, y);
      const s = q.size * (1 + q.glow * 1.2);
      ctx.globalAlpha = q.alpha * sh;
      ctx.drawImage(dotSnow, x - s, y - s, s * 2, s * 2);
      if (q.glow > 0.02) {
        ctx.globalAlpha = Math.min(1, q.glow) * sh;
        ctx.drawImage(dotTurq, x - s * 2.2, y - s * 2.2, s * 4.4, s * 4.4);
        ctx.drawImage(dotSnow, x - s * 0.7, y - s * 0.7, s * 1.4, s * 1.4); // bright core
      }
    }
    ctx.globalAlpha = 1;
    if (pg) drawArcs(pg);
    stats.frames++;
    const cost = performance.now() - cost0; // JS time of this frame (drawing calls included), for the tests
    stats.costMs = stats.costMs ? stats.costMs * 0.95 + cost * 0.05 : cost;
    stats.maxCostMs = Math.max(stats.maxCostMs || 0, cost);

    // watchdog (not in freeze mode)
    if (!freeze) {
      if (!winStart) winStart = now;
      winFrames++;
      if (t > 2 && now - winStart >= 2000) {
        const fps = (winFrames * 1000) / (now - winStart);
        stats.fps = Math.round(fps);
        badWindows = fps < 30 ? badWindows + 1 : 0;
        winStart = now; winFrames = 0;
        if (badWindows >= 2) { destroy('off-lowfps'); return; }
      }
    }
    if (running) raf = requestAnimationFrame(frame);
  }

  function start() {
    if (running || stats.state.startsWith('off')) return;
    running = true; last = performance.now(); winStart = 0; winFrames = 0;
    stats.state = 'running'; hero.dataset.sonar = 'running';
    raf = requestAnimationFrame(frame);
  }
  function stop(reason) {
    if (!running) return;
    running = false; cancelAnimationFrame(raf);
    stats.state = reason; hero.dataset.sonar = reason;
  }

  const io = new IntersectionObserver(([e]) => {
    onScreen = e.isIntersecting;
    if (onScreen && !document.hidden) start(); else stop('paused');
  });
  const onVis = () => { if (document.hidden) stop('paused'); else if (onScreen) start(); };
  const rmq = matchMedia('(prefers-reduced-motion: reduce)');
  const onRm = () => { if (rmq.matches) destroy('off-reduced-motion'); };
  let resizeT = 0;
  const onResize = () => { clearTimeout(resizeT); resizeT = setTimeout(() => { layout(); if (freeze) drawFrozen(); }, 150); };
  const onMove = (e) => {
    const r = hero.getBoundingClientRect();
    pointer.x = e.clientX - r.left; pointer.y = e.clientY - r.top;
    pointer.tx = (pointer.x / W - 0.5); pointer.ty = (pointer.y / H - 0.5);
  };
  const onLeave = () => { pointer.x = pointer.y = -1e4; pointer.tx = pointer.ty = 0; };

  function destroy(reason) {
    stop(reason);
    io.disconnect();
    document.removeEventListener('visibilitychange', onVis);
    rmq.removeEventListener('change', onRm);
    window.removeEventListener('resize', onResize);
    hero.removeEventListener('pointermove', onMove);
    hero.removeEventListener('pointerleave', onLeave);
    canvas.remove();
    stats.state = reason; hero.dataset.sonar = reason;
  }

  function drawFrozen() {
    // one deterministic frame: seeded particles, the ping at a fixed phase, no loop
    t0 = 0;
    const t = FIRST + freezePhase * TRAVEL;
    frame(t * 1000, 0);
    stats.state = 'frozen'; hero.dataset.sonar = 'frozen';
  }

  layout();
  await yieldTask();
  window.addEventListener('resize', onResize, { passive: true });
  rmq.addEventListener('change', onRm);
  if (freeze) {
    // pre-light the snow the ring has already passed (as the live loop would have), then draw once
    const pr = origin.r0 + (1 - Math.pow(1 - freezePhase, 2.2)) * (origin.rMax - origin.r0);
    for (const q of parts) {
      const d = Math.hypot(q.x - origin.x, q.y - origin.y);
      let da = Math.atan2(q.y - origin.y, q.x - origin.x) - origin.a;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) < SPREAD && d < pr && d > pr - 140) q.glow = (1 - (pr - d) / 140) * 0.9;
    }
    drawFrozen();
    canvas.classList.add('is-on');
    return;
  }
  if (fine) {
    hero.addEventListener('pointermove', onMove, { passive: true });
    hero.addEventListener('pointerleave', onLeave, { passive: true });
  }
  document.addEventListener('visibilitychange', onVis);
  io.observe(hero);
  requestAnimationFrame(() => canvas.classList.add('is-on'));
}
