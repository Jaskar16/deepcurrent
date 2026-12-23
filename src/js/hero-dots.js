// The hero. Thousands of dots form a submarine; scrolling turns the same dots into the
// seahorse and then into the DeepCurrent logo. Lazy chunk (three.js), loaded by main.js after load; never requested
// under reduced motion or Save-Data. The still picture (.hero__still) is the same submarine from the same code.
//
// - Each dot carries its place in all three shapes; the vertex shader mixes them, so JavaScript only sets a few numbers
//   (uniforms) per frame, however many dots there are.
// - Pointer: four "pushers" follow the mouse, pen or finger one after another; dots near them move away.
//   Their strength is a spring, so the dots swing back into place when the pointer leaves.
// - Sonar: the logo's three arcs (same radii, thickness and ±60°) leave the bow; the snow they pass lights up.
// - Nothing runs off screen, in a hidden tab or when paused (then: one redraw per scroll change).
// - Watchdog: under 25 fps for two 2-second windows -> half the dots; still slow -> the still picture comes back.
// - Test hooks: ?freeze (one deterministic frame at time 0), &shape=0..2 (0 submarine, 1 seahorse, 2 logo),
//   &push=x,y (a pushed-away frame, CSS px), &bare (shape only, for the still), &t=seconds; ?hero-slow (forces the
//   watchdog); window.__hero = counters for the frame checks.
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
  Matrix4,
  Matrix3,
  Euler,
} from 'three';
import { submarine, seahorse, logo, order, shuffled, random, BOW, LOGO_ASPECT, SEA_ASPECT } from './hero-shapes.js';
import { isPaused, initMotionButton } from './motion.js';
import { joinGl, claimGl, ownsGl, leaveGl, NOISE, PUSH, CALM, PLACE, FRAG, breathe } from './dots-gl.js';

const COUNT = { phone: 9000, wide: 24000 };
const SNOW = { phone: 320, wide: 1100 };
const ARC_DOTS = { phone: 1100, wide: 2600 };
// The still picture's frame, in units of the submarine's scale. Same w and h in tools/hero-still.mjs.
const BOX = { w: 3.2, h: 1.9, ox: 1.42, oy: 1.08 };
const POSE = { yaw: -0.52, pitch: 0.17, roll: -0.045 };
const PING = { period: 5.6, travel: 3.6, start: 1.25 }; // s; the still shows the ping 1.25 s after it left the bow

const DOT_VERT = /* glsl */ `
  attribute vec3 aSea; attribute vec3 aSeaN; attribute vec3 aLogo;
  attribute vec4 aSubC; attribute vec4 aSeaC; attribute vec4 aLogoC;
  attribute vec3 aSize; attribute vec3 aRnd;
  uniform vec2 uView; uniform vec3 uSub; uniform vec3 uSea; uniform vec3 uLogo; // centre x, y, scale (px)
  uniform vec3 uDot; // dot diameter per shape (CSS px)
  uniform mat3 uRotSub; uniform mat3 uRotSea; uniform float uTime; uniform float uDpr; uniform vec2 uMorph;
  uniform float uGrow; // > 1 when the watchdog has halved the dots
  varying vec4 vC;
  ${NOISE} ${PUSH} ${CALM} ${PLACE}
  float turn(float m, float d) { float t = clamp(m * 1.55 - d * 0.55, 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
  void main() {
    // submarine
    vec3 p = position;
    if (aSize.x < 0.0) { float a = uTime * 2.4, c = cos(a), s = sin(a); p.yz = mat2(c, s, -s, c) * p.yz; } // propeller
    vec3 v = uRotSub * p; vec3 n = uRotSub * normal;
    float k = 4.2 / (4.2 - v.z);
    vec2 sub = uSub.xy + vec2(v.x, -v.y) * uSub.z * k;
    float rim = 1.0 - abs(n.z);
    float lit = 0.34 + 0.42 * max(0.0, n.y * 0.8 + n.x * 0.35) + 0.6 * rim * rim * rim;
    float aS = aSubC.a * (n.z > -0.05 ? lit + step(0.95, aSubC.a) * 0.3 : 0.09);
    // seahorse
    vec3 w = uRotSea * aSea; vec3 m = uRotSea * aSeaN;
    float kw = 3.0 / (3.0 - w.z);
    vec2 sea = uSea.xy + vec2(w.x, -w.y) * uSea.z * kw;
    float rimW = 1.0 - abs(m.z);
    float aW = aSeaC.a * (m.z > -0.02 ? 0.34 + 0.4 * max(0.0, m.y * 0.7 + m.x * 0.4) + 0.75 * rimW * rimW + step(0.95, aSeaC.a) * 0.45 : 0.12);
    // logo; its sonar arcs (z > 0) pulse one after another
    vec2 name = uLogo.xy + vec2(aLogo.x, -aLogo.y) * uLogo.z;
    float beat = 0.72 + 0.28 * sin(aLogo.x * 60.0 - uTime * 2.6);
    float aL = aLogoC.a * (aLogo.z > 0.0005 ? beat : 1.0);

    float a = turn(uMorph.x, aRnd.x), b = turn(uMorph.y, aRnd.y);
    vec2 q = mix(mix(sub, sea, a), name, b);
    float loose = 4.0 * (a * (1.0 - a) * (1.0 - b) + b * (1.0 - b)); // 1 half way between two shapes
    // Between shapes each dot is carried through the flow field: four small steps, each read where the last one
    // ended, and the field turns as the morph goes on, so the paths curl like a current instead of running straight.
    // While a shape holds, loose = 0 and nothing moves.
    if (loose > 0.001) {
      vec2 u = q / uSub.z;
      float phase = uTime * 0.2 + (a + b) * 2.4 + aRnd.z * 0.5;
      float stepLen = loose * (0.035 + 0.035 * aRnd.x);
      for (int i = 0; i < 6; i++) u += curl(u * 1.7, phase + float(i) * 0.3) * stepLen;
      // and the whole cloud turns in one big eddy, faster near its middle, so it winds into spiral arms
      vec2 c0 = mix(mix(uSub.xy, uSea.xy, a), uLogo.xy, b) / uSub.z;
      vec2 d = u - c0;
      float turnA = loose * (1.5 + 0.7 * aRnd.y) * exp(-length(d) * 0.5);
      u = c0 + mat2(cos(turnA), sin(turnA), -sin(turnA), cos(turnA)) * d;
      q = u * uSub.z;
    }
    q += current(aRnd.xy * 40.0, uTime * 1.6) * uSub.z * mix(0.0022, 0.0009, b);
    q += pushed(q, aRnd.z);
    vC = mix(mix(vec4(aSubC.rgb, aS), vec4(aSeaC.rgb, aW), a), vec4(aLogoC.rgb, aL), b);
    vC.a = min(1.0, vC.a) * calm(q);
    float size = mix(mix(uDot.x * abs(aSize.x) * k, uDot.y * aSize.y * kw, a), uDot.z * aSize.z, b) * (0.82 + 0.36 * aRnd.y) * uDpr * uGrow;
    vC.a *= min(1.0, size * size / 1.21); // smaller than a device pixel: dimmer instead of flickering
    gl_PointSize = max(size, 1.1) + 0.9;
    gl_Position = vC.a < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : place(q, uView);
  }`;

const SNOW_VERT = /* glsl */ `
  attribute vec4 aRnd;
  uniform vec2 uView; uniform float uTime; uniform float uDpr; uniform float uIn; uniform vec4 uPing; uniform float uDir; uniform float uS;
  varying vec4 vC;
  ${NOISE} ${PUSH} ${CALM} ${PLACE}
  void main() {
    float depth = aRnd.z * aRnd.z; // few near flakes, many far ones
    vec2 speed = vec2(-(9.0 + 30.0 * depth), 4.0 + 9.0 * depth); // the sub moves right, so the water passes to the left
    vec2 q = mod(position.xy * (uView + 40.0) + speed * uTime, uView + 40.0) - 20.0;
    q += current(q / 260.0 + aRnd.w * 6.0, uTime * 0.35) * (4.0 + 10.0 * depth);
    q += pushed(q, aRnd.w) * 0.8;
    // sonar: behind the outer ring's front the snow glows and fades
    vec2 d = q - uPing.xy; float r = length(d); float ang = abs(atan(d.y, d.x) - uDir);
    float glow = (1.0 - smoothstep(0.95, 1.25, ang)) * step(r, uPing.z) * exp(-(uPing.z - r) / (0.34 * uS)) * uPing.w;
    float s = (0.9 + 2.0 * depth) * (1.0 + glow * 0.9);
    vC = vec4(mix(vec3(0.62, 0.75, 0.78), vec3(0.42, 0.95, 0.89), min(1.0, glow * 1.4)), (0.14 + 0.38 * aRnd.w * (0.4 + depth) + glow) * uIn);
    vC.a = min(1.0, vC.a) * mix(0.1, 1.0, calm(q));
    gl_PointSize = s * uDpr + 0.9;
    gl_Position = place(q, uView);
  }`;

const ARC_VERT = /* glsl */ `
  attribute vec3 aRnd; // position = mid radius, thickness (both relative to the outer arc), angle
  uniform vec2 uView; uniform float uDpr; uniform vec4 uPing; uniform float uDir; uniform float uEdge; uniform float uS; uniform float uDotA;
  varying vec4 vC;
  ${PUSH} ${CALM} ${PLACE}
  void main() {
    float thick = min(position.y * uPing.z, 0.052 * uS);
    float r = position.x * uPing.z + aRnd.x * thick;
    float a = position.z + uDir;
    vec2 q = uPing.xy + r * vec2(cos(a), sin(a));
    q += pushed(q, aRnd.y);
    float edge = 1.0 - smoothstep(uEdge - 0.16 * uS, uEdge, q.x);
    vC = vec4(0.169, 0.769, 0.722, uPing.w * (0.5 + 0.5 * aRnd.y) * edge * calm(q));
    gl_PointSize = uDotA * (0.8 + 0.4 * aRnd.z) * uDpr + 0.9;
    gl_Position = place(q, uView);
  }`;

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (x, a, b) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
// Scroll 0..1 -> morph 0..2. Each shape holds still for a part of the way, so it can be recognised.
const morphAt = (p) => smooth(p, 0.1, 0.38) + smooth(p, 0.56, 0.84);

function randomAttribute(n, k, seed) {
  const R = random(seed);
  const a = new Float32Array(n * k);
  for (let i = 0; i < a.length; i++) a[i] = R();
  return new BufferAttribute(a, k);
}

// The three shapes as one geometry: dot k has a place in each of them.
async function buildDots(N, kind) {
  const shapes = [submarine(N)];
  await breathe();
  shapes.push(await seahorse(N));
  await breathe();
  shapes.push(await logo(N, kind === 'phone' ? 1 : 1.5));
  await breathe();
  const to = shuffled(N);
  const geo = new BufferGeometry();
  const sizes = new Float32Array(N * 3);
  const names = [
    ['position', 'normal', 'aSubC'],
    ['aSea', 'aSeaN', 'aSeaC'],
    ['aLogo', null, 'aLogoC'],
  ];
  for (let s = 0; s < 3; s++) {
    const o = shapes[s];
    const from = order(o);
    const p = new Float32Array(N * 3);
    const n = new Float32Array(N * 3);
    const c = new Uint8Array(N * 4);
    for (let r = 0; r < N; r++) {
      const a = from[r];
      const b = to[r];
      for (let j = 0; j < 3; j++) {
        p[b * 3 + j] = o.p[a * 3 + j];
        n[b * 3 + j] = o.n[a * 3 + j];
      }
      for (let j = 0; j < 4; j++) c[b * 4 + j] = o.c[a * 4 + j];
      sizes[b * 3 + s] = o.s[a];
    }
    geo.setAttribute(names[s][0], new BufferAttribute(p, 3));
    if (names[s][1]) geo.setAttribute(names[s][1], new BufferAttribute(n, 3));
    geo.setAttribute(names[s][2], new BufferAttribute(c, 4, true));
    await breathe();
  }
  geo.setAttribute('aSize', new BufferAttribute(sizes, 3));
  geo.setAttribute('aRnd', randomAttribute(N, 3, 21));
  return geo;
}

function buildArcs(A) {
  // logo: mid radii 5.8 / 14.0 / 23.85, thickness 3.79 / 4.60 / 5.40, relative to the outer arc
  const geo = new BufferGeometry();
  const pos = new Float32Array(A * 3);
  const rnd = new Float32Array(A * 3);
  const R = random(41);
  for (let i = 0; i < A; i++) {
    const u = R();
    const k = u < 0.2 ? 0 : u < 0.52 ? 1 : 2;
    pos.set([[0.243, 0.585, 1][k], [0.159, 0.193, 0.226][k], (R() - 0.5) * 2 * (Math.PI / 3)], i * 3);
    const edge = R();
    rnd.set([edge < 0.2 ? -0.5 : edge < 0.4 ? 0.5 : R() - 0.5, R(), R()], i * 3);
  }
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('aRnd', new BufferAttribute(rnd, 3));
  return geo;
}

export async function startHeroDots(hero) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const params = new URLSearchParams(location.search);
  const freeze = params.has('freeze');
  const bare = params.has('bare');
  const slow = params.has('hero-slow');
  const pin = hero.querySelector('.hero__pin');
  const still = hero.querySelector('.hero__still');
  const stage = still.querySelector('img');
  const content = hero.querySelector('.hero__content');
  const button = hero.querySelector('.hero__motion');
  const gauge = document.querySelector('.gauge');
  // Phones in either orientation get the phone dot count, so turning the phone never needs a new canvas.
  // (The pin and the morph follow the CSS pin query by themselves: unpinned, `travel` is 0 and the shape stays the sub.)
  const kind = matchMedia('(max-width: 47.99em), (max-height: 31.99em) and (pointer: coarse)').matches
    ? 'phone'
    : 'wide';
  const header = document.querySelector('.site-header');
  const N = COUNT[kind];
  const stats = {
    state: 'loading',
    frames: 0,
    count: N,
    snow: SNOW[kind],
    arcs: ARC_DOTS[kind],
    jsMs: 0,
    morph: 0,
    dpr: 1,
  };
  window.__hero = stats;

  // ---------- renderer first: without WebGL nothing else is worth doing ----------
  // The page's one canvas + renderer (dots-gl.js), shared with the donate block's seahorse. The hero claims it
  // whenever it comes on screen; while the seahorse has it, the hero draws nothing (it is off screen then anyway).
  const owner = { release: () => owner.onRelease?.(), lost: () => owner.onLost?.() }; // set once the run code exists
  const gl = joinGl(owner, { freeze });
  if (!gl) {
    stats.state = 'no-webgl';
    return;
  } // the still picture stays
  const { canvas, context, renderer } = gl;
  let broken = false;
  renderer.debug.onShaderError = () => {
    broken = true;
  };
  // Reduced motion switched on while this file or the shaders load: the still picture stays
  const isReduced = () => {
    if (!reduce.matches) return false;
    leaveGl(owner);
    stats.state = 'reduced-motion';
    return true;
  };
  await breathe();
  const geo = await buildDots(N, kind);
  if (isReduced()) return;
  const snowGeo = new BufferGeometry();
  snowGeo.setAttribute('position', randomAttribute(SNOW[kind], 3, 31));
  snowGeo.setAttribute('aRnd', randomAttribute(SNOW[kind], 4, 32));
  const arcGeo = buildArcs(ARC_DOTS[kind]);

  const shared = {
    uView: { value: new Vector2() },
    uTime: { value: 0 },
    uDpr: { value: 1 },
    uPush: { value: [0, 1, 2, 3].map(() => new Vector4(-9999, -9999, 0, 1)) },
    uText: { value: new Vector4() },
    uPing: { value: new Vector4() }, // bow x, y, outer radius (px), strength
    uDir: { value: 0 },
    uS: { value: 1 },
    uIn: { value: freeze ? 1 : 0 }, // the snow fades in
    uEdge: { value: 0 }, // the arcs end before this x (the depth gauge)
    uTop: { value: 0 },
    uDotA: { value: 1 },
  };
  const dots = {
    uSub: { value: new Vector3() },
    uSea: { value: new Vector3() },
    uLogo: { value: new Vector3() },
    uDot: { value: new Vector3() },
    uRotSub: { value: new Matrix3() },
    uRotSea: { value: new Matrix3() },
    uMorph: { value: new Vector2() },
    uGrow: { value: 1 },
  };
  const materials = [];
  const scene = new Scene();
  const camera = new Camera(); // the shaders work in screen pixels: no projection needed
  const add = (geometry, vertexShader, renderOrder, own = {}) => {
    const points = new Points(
      geometry,
      new ShaderMaterial({
        vertexShader,
        fragmentShader: FRAG,
        uniforms: { ...shared, ...own },
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
      }),
    );
    materials.push(points.material);
    points.frustumCulled = false;
    points.renderOrder = renderOrder;
    scene.add(points);
    return points;
  };
  const snow = add(snowGeo, SNOW_VERT, 0);
  const arcs = add(arcGeo, ARC_VERT, 1);
  add(geo, DOT_VERT, 2, dots);
  snow.visible = !bare;

  // ---------- layout: read from the page, so the dots sit exactly where the still picture is ----------
  let S = 1; // the submarine's scale in px
  let travel = 0; // px of scrolling while the hero is pinned
  let pinTop = 0;
  let progress = 0;
  const home = { x: 0, y: 0 }; // the submarine's place without bobbing
  const readScroll = () => {
    pinTop = pin.getBoundingClientRect().top;
    progress = travel > 50 ? clamp(-hero.getBoundingClientRect().top / travel, 0, 1) : 0;
  };
  const layout = () => {
    const box = pin.getBoundingClientRect();
    const st = stage.getBoundingClientRect(); // the picture is "object-fit: contain": the same fit is repeated here
    const dpr = Math.min(window.devicePixelRatio || 1, bare ? 3 : 2);
    if (ownsGl(owner)) {
      renderer.setPixelRatio(dpr);
      renderer.setSize(box.width, box.height, false);
    }
    stats.dpr = dpr;
    shared.uDpr.value = dpr;
    shared.uView.value.set(box.width, box.height);
    S = Math.min(st.width / BOX.w, st.height / BOX.h);
    stats.S = S;
    shared.uS.value = S;
    const left = st.left - box.left;
    const top = st.top - box.top;
    const leftAligned = getComputedStyle(stage).objectPosition.startsWith('0');
    home.x = left + (leftAligned ? 0 : (st.width - BOX.w * S) / 2) + BOX.ox * S;
    home.y = top + (st.height - BOX.h * S) / 2 + BOX.oy * S;
    // the seahorse and the logo use the part of the stage that is on screen, up to the depth gauge
    const g = gauge ? gauge.getBoundingClientRect() : null;
    const gaugeX = g && g.width ? g.left - box.left : 0;
    const x0 = Math.max(20, left);
    const vw = Math.min(left + st.width, gaugeX ? gaugeX - 28 : box.width - 20) - x0;
    const cx = x0 + vw / 2;
    // The header stays on screen while the hero is pinned, so the shapes start below its logo and buttons.
    // Text below the stage (phones, tablets): the shapes end above the title.
    const stacked = left < 1;
    const hb = header
      ? Math.max(
          ...[...header.querySelectorAll('.logo, .menu-toggle, .site-nav')]
            .filter((e) => getComputedStyle(e).position === 'static')
            .map((e) => e.getBoundingClientRect())
            .filter((r) => r.height)
            .map((r) => r.bottom - header.getBoundingClientRect().top),
        ) + 10
      : 20;
    const y0 = Math.max(stacked ? 20 : top, hb);
    shared.uTop.value = header ? hb - 10 : 0;
    const titleTop = content.firstElementChild.getBoundingClientRect().top - box.top;
    const vh = (stacked ? Math.min(top + st.height, titleTop - 14) : top + st.height) - y0;
    const cy = y0 + vh / 2;
    const seaH = Math.min(vh * 0.96, (vw / SEA_ASPECT) * 0.96, S * 2.75);
    const logoW = Math.min(vw * (gaugeX ? 0.92 : 1), vh * LOGO_ASPECT, 900);
    dots.uSea.value.set(cx, cy, seaH);
    dots.uLogo.value.set(cx, cy, logoW);
    const per = Math.sqrt(24000 / N); // fewer dots: each a little larger, same coverage
    dots.uDot.value.set(S * 0.0065 * per, seaH * 0.003 * per, logoW * 0.00212 * per);
    shared.uDotA.value = S * 0.0078 * Math.sqrt(per);
    shared.uEdge.value = gaugeX ? gaugeX - 10 : box.width + S * 0.1;
    const range = document.createRange(); // the title's box is wider than its words
    const rects = [...content.children].map((e) => {
      range.selectNodeContents(e);
      return range.getBoundingClientRect();
    });
    shared.uText.value.set(
      Math.min(...rects.map((r) => r.left)) - box.left - 8,
      Math.min(...rects.map((r) => r.top)) - box.top - 2,
      Math.max(...rects.map((r) => r.right)) - box.left + 4,
      Math.max(...rects.map((r) => r.bottom)) - box.top + 8,
    );
    travel = hero.offsetHeight - pin.offsetHeight;
    readScroll();
  };

  // ---------- one frame ----------
  let time = Number(params.get('t')) || 0;
  let morph = 0;
  const euler = new Euler(0, 0, 0, 'ZXY');
  const m4 = new Matrix4();
  const bow = new Vector3();
  const draw = () => {
    shared.uTime.value = time;
    // drifting in the current: slow turn, tilt, bob
    euler.set(
      POSE.pitch + 0.035 * Math.sin(time * 0.43),
      POSE.yaw + 0.15 * Math.sin(time * 0.31),
      POSE.roll + 0.03 * Math.sin(time * 0.52),
    );
    dots.uRotSub.value.setFromMatrix4(m4.makeRotationFromEuler(euler));
    const x = home.x + S * 0.03 * Math.sin(time * 0.37);
    const y = home.y + S * 0.022 * Math.sin(time * 0.7);
    dots.uSub.value.set(x, y, S);
    euler.set(0.05 * Math.sin(time * 0.5), 0.26 * Math.sin(time * 0.45 + 0.6), 0.025 * Math.sin(time * 0.6));
    dots.uRotSea.value.setFromMatrix4(m4.makeRotationFromEuler(euler));
    dots.uMorph.value.set(clamp(morph, 0, 1), clamp(morph - 1, 0, 1));
    // the ping
    bow.set(BOW, 0, 0).applyMatrix3(dots.uRotSub.value);
    const k = 4.2 / (4.2 - bow.z);
    const t = (time + PING.start) % PING.period;
    const f = clamp(t / PING.travel, 0, 1);
    const strength = smooth(t, 0, 0.25) * (1 - smooth(f, 0.62, 1)) * (1 - smooth(morph, 0, 0.22));
    shared.uDir.value = Math.atan2(-bow.y, bow.x) * 0.8;
    shared.uPing.value.set(
      x + (bow.x * k - 0.05) * S,
      y - bow.y * k * S,
      S * (0.1 + 0.74 * (1 - (1 - f) ** 1.7)),
      strength,
    );
    arcs.visible = strength > 0.001;
    renderer.render(scene, camera);
    stats.frames += 1;
    stats.morph = morph;
  };

  // ---------- pointer ----------
  const pointer = { x: 0, y: 0, on: false, until: 0, s: 0, v: 0, trail: [0, 1, 2, 3].map(() => [0, 0]) };
  const stepPointer = (dt, now) => {
    const active = pointer.on || now < pointer.until;
    pointer.v += (((active ? 1 : 0) - pointer.s) * (active ? 150 : 46) - pointer.v * (active ? 20 : 7.5)) * dt; // quick out, soft swing back
    pointer.s = clamp(pointer.s + pointer.v * dt, -0.16, 1.05);
    stats.push = pointer.s;
    let tx = pointer.x;
    let ty = pointer.y - pinTop;
    const R = Math.max(74, S * 0.5);
    pointer.trail.forEach((p, i) => {
      const f = 1 - Math.exp(-dt * (i ? 9 : 22));
      p[0] += (tx - p[0]) * f;
      p[1] += (ty - p[1]) * f;
      shared.uPush.value[i].set(p[0], p[1], pointer.s * (i ? 0.34 : 0.8), R * (1 - i * 0.12));
      [tx, ty] = p;
    });
  };

  // Takes the shared canvas into the hero (first start, or back from the donate block): same size and pose at once.
  const take = (cls) => {
    if (!claimGl(owner)) return;
    canvas.className = cls;
    pin.append(canvas);
    layout();
  };

  // ---------- frozen frame for tests and for the still ----------
  if (freeze) {
    take('hero__canvas');
    const forced = params.get('shape');
    morph = forced === null ? morphAt(progress) : Number(forced);
    const at = (params.get('push') || '').split(',').map(Number);
    if (at.length === 2) {
      Object.assign(pointer, { x: at[0], y: at[1] + pinTop, s: 1, on: true, trail: pointer.trail.map(() => [...at]) });
      stepPointer(0.0001, 0);
    }
    draw();
    if (broken) return;
    canvas.classList.add('is-on', 'is-instant');
    initMotionButton(button);
    button.hidden = bare;
    still.classList.add('is-replaced');
    stats.state = 'frozen';
    stats.freezeAt = (s, t = time) => {
      morph = s;
      time = t;
      take('hero__canvas is-on is-instant');
      layout();
      draw();
    };
    hero.dataset.hero = 'frozen';
    new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !ownsGl(owner)) {
        take('hero__canvas is-on is-instant');
        draw();
      }
    }).observe(pin);
    return;
  }

  // ---------- run ----------
  let raf = 0;
  let last = 0;
  let seen = true;
  let alive = true;
  let clock = 0; // stands still until the still picture has been swapped out
  let warm = 0;
  let windowMs = 0;
  let windowFrames = 0;
  let slowWindows = 0;
  let halved = false;
  const listeners = new AbortController(); // takes the page's listeners (document, window) off when the effect stops
  const { signal } = listeners;
  let observer;
  let resize;

  const stop = (state) => {
    // back to the still picture; the hero's height does not change
    if (!alive) return;
    alive = false;
    listeners.abort();
    stats.state = state;
    hero.dataset.hero = state;
    cancelAnimationFrame(raf);
    observer?.disconnect();
    resize?.disconnect();
    still.classList.remove('is-replaced');
    if (ownsGl(owner)) canvas.classList.remove('is-on');
    button.hidden = true;
    leaveGl(owner); // the last owner to leave releases the context and removes the canvas
    setTimeout(() => {
      [geo, snowGeo, arcGeo, ...materials].forEach((x) => x.dispose());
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
    if (slowWindows < 2) return;
    slowWindows = 0;
    if (halved) {
      stop('too-slow');
      return;
    }
    halved = true;
    geo.setDrawRange(0, Math.round(N / 2)); // the dots are shuffled: any half is an even half
    snowGeo.setDrawRange(0, Math.round(SNOW[kind] / 2));
    dots.uGrow.value = 1.25;
    stats.count = Math.round(N / 2);
    stats.state = 'halved';
  };

  const frame = (now) => {
    raf = 0;
    if (!alive) return;
    const t0 = performance.now();
    const paused = isPaused();
    const gap = last ? now - last : 16;
    const dt = Math.min(gap / 1000, 0.05);
    last = now;
    if (slow) while (performance.now() - t0 < 60); // test hook
    const target = morphAt(progress);
    morph = paused ? target : morph + (target - morph) * (1 - Math.exp(-dt * 9));
    if (Math.abs(target - morph) < 0.0005) morph = target;
    if (paused) shared.uIn.value = 1;
    else {
      time += dt * clock;
      shared.uIn.value = Math.min(1, shared.uIn.value + dt * 0.8 * clock);
      stepPointer(dt, now);
      watch(gap);
    }
    if (!alive) return;
    draw();
    stats.jsMs += performance.now() - t0;
    if (!paused) ask();
  };
  const ask = () => {
    if (!raf && alive && seen && !document.hidden && ownsGl(owner)) raf = requestAnimationFrame(frame);
  };
  const sleep = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };
  const wake = () => {
    readScroll();
    last = 0;
    windowMs = 0;
    windowFrames = 0;
    ask();
  };

  owner.onRelease = sleep;
  owner.onLost = () => stop('context-lost');
  // Normally the hero is on screen here. If the reader is already down at the donate block (and its seahorse has the
  // canvas), the hero waits: the observer below takes the canvas when the hero comes back on screen.
  const r0 = pin.getBoundingClientRect();
  let first = !gl.current || (r0.bottom > 0 && r0.top < innerHeight);
  if (first) {
    take('hero__canvas');
    canvas.remove(); // it goes into the hero only after the first frame is drawn
  } else layout();
  morph = morphAt(progress); // reloaded half way down: start in that shape, no replay
  // shaders compile in the background where the browser can (Firefox can't)
  if (context.getExtension('KHR_parallel_shader_compile')) await renderer.compileAsync(scene, camera);
  if (isReduced()) return;
  first &&= ownsGl(owner); // the seahorse may have taken the canvas in the meantime
  if (first) draw();
  if (broken || context.isContextLost()) {
    leaveGl(owner);
    stats.state = 'no-webgl';
    return;
  }
  if (first) {
    pin.append(canvas);
    // Swap: the canvas (same pose as the still, clock standing) fades in over it; only then the still goes.
    requestAnimationFrame(() => {
      if (!ownsGl(owner)) return;
      canvas.classList.add('is-on');
      if (morph > 0.001) still.classList.add('is-replaced');
      setTimeout(() => {
        if (alive) {
          still.classList.add('is-replaced');
          clock = 1;
        }
      }, 320);
    });
  }
  initMotionButton(button, signal);
  button.hidden = false;
  stats.state = 'running';
  hero.dataset.hero = 'running';

  observer = new IntersectionObserver(([e]) => {
    seen = e.isIntersecting;
    if (!seen) {
      sleep();
      return;
    }
    if (alive && !ownsGl(owner)) {
      // back from the donate block: drawn before it shows
      take('hero__canvas is-on');
      draw();
      still.classList.add('is-replaced');
      clock = 1;
    }
    wake();
  });
  observer.observe(pin);
  resize = new ResizeObserver(() => {
    if (alive) {
      layout();
      ask();
    }
  });
  resize.observe(pin);
  document.fonts.ready.then(() => {
    if (alive) {
      layout();
      ask();
    }
  });
  document.addEventListener('visibilitychange', () => (document.hidden ? sleep() : wake()), { signal });
  document.addEventListener(
    'dc:motion',
    () => {
      pointer.on = false;
      wake();
    },
    { signal },
  );
  addEventListener(
    'scroll',
    () => {
      if (alive && seen) {
        readScroll();
        ask();
      }
    },
    { passive: true, signal },
  );
  reduce.addEventListener(
    'change',
    (e) => {
      if (e.matches) stop('reduced-motion');
    },
    { signal },
  );

  // Mouse and pen: pointer events. Finger: passive touch events, because the browser cancels pointer events when a
  // drag becomes a scroll, while touchmove keeps coming; nothing is prevented, so the page scrolls as usual.
  const at = (x, y) => {
    if (isPaused()) return;
    pointer.x = x;
    pointer.y = y;
    if (!pointer.on && Math.abs(pointer.s) < 0.05)
      pointer.trail.forEach((p) => {
        p[0] = x;
        p[1] = y - pinTop;
      });
    pointer.on = true;
  };
  pin.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'touch') at(e.clientX, e.clientY);
    },
    { passive: true },
  );
  pin.addEventListener(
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
  }; // a short tap is still visible
  pin.addEventListener('touchstart', touch, { passive: true });
  pin.addEventListener('touchmove', touch, { passive: true });
  pin.addEventListener('touchend', lift, { passive: true });
  pin.addEventListener('touchcancel', lift, { passive: true });
  ask();
}
