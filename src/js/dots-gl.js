// DeepCurrent moodul 3 (M3-E): what the two dot effects share (the hero in hero-dots.js, the seahorse in
// dot-seahorse.js): ONE WebGL context per page, and the shader pieces both use.
//
// One context: there is a single canvas + WebGLRenderer. Each effect joins as an "owner"; the one on screen claims the
// canvas, which moves into its box (the other one is told to stop drawing). The hero and the donate block are never on
// screen together, so moving the canvas costs nothing, and the shaders compiled for one stay compiled. When the last
// owner leaves (watchdog, reduced motion), the context is released (WEBGL_lose_context) and the canvas removed.
// If the browser takes the context away, every owner goes back to its still picture.
import { WebGLRenderer } from 'three';

let gl = null; // { canvas, context, renderer, owners: Set, current }

export function joinGl(owner, { freeze = false } = {}) {
  if (!gl) {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    const context = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: freeze,
    });
    if (!context) return null; // the still pictures stay
    const renderer = new WebGLRenderer({ canvas, context, alpha: true });
    renderer.setClearColor(0x000000, 0);
    gl = { canvas, context, renderer, owners: new Set(), current: null };
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      // M3-F: our own forceContextLoss() in leaveGl() fires this after gl is gone (WebKit): nobody to tell then
      if (!gl || gl.canvas !== canvas) return;
      const all = [...gl.owners];
      all.forEach((o) => o.lost());
    });
  }
  gl.owners.add(owner);
  return gl;
}

// Moves the canvas to this owner (the previous one is released first). Returns true if it changed hands.
export function claimGl(owner) {
  if (!gl || gl.current === owner) return false;
  const before = gl.current;
  gl.current = owner;
  before?.release();
  return true;
}

export const ownsGl = (owner) => Boolean(gl && gl.current === owner);

export function leaveGl(owner) {
  if (!gl || !gl.owners.has(owner)) return;
  gl.owners.delete(owner);
  if (gl.current === owner) gl.current = null;
  if (gl.owners.size) return;
  const { canvas, context, renderer } = gl;
  gl = null;
  setTimeout(() => {
    canvas.remove();
    const lost = context.isContextLost();
    renderer.dispose();
    if (!lost) renderer.forceContextLoss();
  }, 400); // after the fade back to the still
}

// ---------- shader pieces ----------
export const NOISE = /* glsl */ `
  vec2 current(vec2 p, float t) { // a cheap swirling field
    return vec2(sin(p.y * 3.1 + t * 0.7) + 0.5 * sin(p.y * 7.3 - p.x * 2.0 + t), cos(p.x * 2.7 - t * 0.6) + 0.5 * cos(p.x * 6.1 + p.y * 3.0 + t * 1.1));
  }
  // M3-D2: a flow field without sources or sinks (the curl of a stream function), so dots circle in eddies
  // like water instead of bunching up. psi = sin(1.7x + t) sin(1.3y - 0.8t) + 0.5 sin(3.1x - 2.3y + 1.3t)
  vec2 curl(vec2 p, float t) {
    float a = p.x * 1.7 + t, b = p.y * 1.3 - t * 0.8, c = p.x * 3.1 - p.y * 2.3 + t * 1.3;
    float dx = 1.7 * cos(a) * sin(b) + 1.55 * cos(c);
    float dy = 1.3 * sin(a) * cos(b) - 1.15 * cos(c);
    return vec2(dy, -dx);
  }`;
export const PUSH = /* glsl */ `
  uniform vec4 uPush[4]; // x, y (px), strength, radius
  vec2 pushed(vec2 q, float rnd) {
    vec2 o = vec2(0.0);
    for (int i = 0; i < 4; i++) {
      vec2 d = q - uPush[i].xy;
      float l = length(d) + 0.001;
      float f = max(0.0, 1.0 - l / uPush[i].w);
      vec2 dir = d / l;
      o += (dir * (0.45 + 0.9 * rnd) + vec2(-dir.y, dir.x) * (rnd - 0.35) * 0.5) * f * uPush[i].w * 0.72 * uPush[i].z;
    }
    return o;
  }`;
export const CALM = /* glsl */ `
  uniform vec4 uText; // the text block: x0, y0, x1, y1 (px). Dots inside it are dimmed, so the words stay readable
  uniform float uTop; // M3-D2: the header's bottom (px); dots above it are dimmed too, so its words stay readable
  float calm(vec2 q) {
    vec2 d = max(uText.xy - q, q - uText.zw);
    return smoothstep(-6.0, 34.0, max(d.x, d.y)) * smoothstep(uTop - 10.0, uTop + 6.0, q.y);
  }`;
export const PLACE = /* glsl */ `
  vec4 place(vec2 q, vec2 view) { return vec4(q.x / view.x * 2.0 - 1.0, 1.0 - q.y / view.y * 2.0, 0.0, 1.0); }`;
export const FRAG = /* glsl */ `
  varying vec4 vC;
  void main() {
    float a = vC.a * (1.0 - smoothstep(0.26, 0.5, length(gl_PointCoord - 0.5)));
    gl_FragColor = vec4(vC.rgb * a, a); // premultiplied
  }`;

// Setup in short steps: the main thread gets a break between them.
export const breathe = () =>
  new Promise((r) => (window.scheduler && scheduler.yield ? scheduler.yield().then(r) : setTimeout(r, 0)));
