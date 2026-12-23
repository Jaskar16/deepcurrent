// DeepCurrent moodul 3: the three dot shapes of the hero (submarine, L5 seahorse, stacked logo).
// Every shape is a list of the SAME number of dots: position (p), surface normal (n), colour + alpha (c), size (s).
// All random numbers are seeded, so the shape is identical on every load and in the still picture.
import seahorseSvg from '../shapes/seahorse.svg?raw';
import logoSvg from '../shapes/logo-stacked.svg?raw';
import { SEA, LOGO } from './dot-palette.js'; // C1: seahorse + logo palette (the submarine keeps the colours below)

const MIST = [234, 244, 244]; // mist-100 #EAF4F4
const TURQ = [43, 196, 184]; // turquoise-500 #2BC4B8
const LIGHT = [127, 227, 218]; // turquoise-300 #7FE3DA
const CORAL = [255, 131, 97]; // coral-400 #FF8361
const TAU = Math.PI * 2;

export function random(seed) {
  // mulberry32
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shape(n) {
  const o = {
    p: new Float32Array(n * 3),
    n: new Float32Array(n * 3),
    c: new Uint8Array(n * 4),
    s: new Float32Array(n),
    i: 0,
    max: n,
  };
  o.add = (x, y, z, nx, ny, nz, col, alpha, size = 1) => {
    const i = o.i;
    if (i >= n) return;
    o.p.set([x, y, z], i * 3);
    o.n.set([nx, ny, nz], i * 3);
    o.c.set([col[0], col[1], col[2], Math.min(255, alpha * 255)], i * 4);
    o.s[i] = size;
    o.i += 1;
  };
  return o;
}

// ---------- Submarine: own geometry, bow at +x, up = +y, hull radius 0.4 ----------
const HULL_BACK = -1.12;
const HULL_FRONT = 0.98;
export const BOW = HULL_FRONT;
const hullR = (x) => {
  if (x > 0.5) return 0.4 * Math.sqrt(Math.max(0, 1 - ((x - 0.5) / 0.48) ** 2));
  if (x > -0.4) return 0.4;
  return 0.4 * (1 - 0.8 * ((-0.4 - x) / 0.72) ** 1.7);
};

export function submarine(count) {
  const R = random(85);
  const o = shape(count);
  const N = (share) => Math.round(count * share);
  const hullPoint = (x, t, col, alpha, size, lift = 0) => {
    const r = hullR(x);
    const slope = (hullR(x + 0.004) - hullR(x - 0.004)) / 0.008;
    const l = Math.hypot(1, slope);
    o.add(
      x,
      (r + lift) * Math.cos(t),
      (r + lift) * Math.sin(t),
      -slope / l,
      Math.cos(t) / l,
      Math.sin(t) / l,
      col,
      alpha,
      size,
    );
  };
  // bright ribs: a double line at the glass nose, single lines along the body
  const rib = (x, n, col, alpha, size) => {
    for (let i = 0; i < n; i++) hullPoint(x + (R() - 0.5) * 0.008, (TAU * (i + R())) / n, col, alpha, size, 0.008);
  };
  [0.24, 0.02, -0.2, -0.42, -0.64, -0.86].forEach((x) => rib(x, N(0.02), MIST, 1, 1.05));
  rib(0.5, N(0.03), TURQ, 1, 1.25);
  rib(0.46, N(0.022), MIST, 1, 1.05);
  [0.68, 0.84].forEach((x) => rib(x, N(0.013), LIGHT, 0.95, 1));
  // stringers: lines along the hull, and the glass nose's meridians
  for (let k = 0; k < 8; k++) {
    const t = (TAU * (k + 0.5)) / 8;
    for (let i = 0; i < N(0.006); i++)
      hullPoint(HULL_BACK + R() * (0.46 - HULL_BACK), t + (R() - 0.5) * 0.012, MIST, 0.62, 0.9, 0.004);
    for (let i = 0; i < N(0.0038); i++) hullPoint(0.5 + R() * 0.475, t, LIGHT, 0.85, 0.95, 0.004);
  }
  // tower: a rounded, slightly tapered box with a bright rim, a rail and a stripe
  const TX = 0.0;
  const towerXZ = (t, h) => {
    const c = Math.cos(t);
    const s = Math.sin(t);
    const e = 0.62;
    const k = 1 - 0.16 * h;
    return [
      TX + 0.27 * k * Math.sign(c) * Math.abs(c) ** e - 0.05 * h,
      0.15 * k * Math.sign(s) * Math.abs(s) ** e,
      c,
      s,
    ];
  };
  const tower = (n, h0, h1, col, alpha, size) => {
    for (let i = 0; i < n; i++) {
      const h = h0 + R() * (h1 - h0);
      const [x, z, c, s] = towerXZ(R() * TAU, h);
      o.add(x, 0.34 + h * 0.32, z, c * 0.8, 0.12, s, col, alpha, size);
    }
  };
  tower(N(0.055), 0.05, 1, MIST, 0.85, 1);
  tower(N(0.018), 0.985, 1, MIST, 1, 1.15);
  tower(N(0.012), 0.7, 0.72, TURQ, 1, 1.05);
  for (let i = 0; i < N(0.016); i++) {
    // tower roof
    const [x, z] = towerXZ(R() * TAU, 1);
    const q = Math.sqrt(R());
    o.add(TX - 0.05 + (x - TX + 0.05) * q, 0.66, z * q, 0, 1, 0, LIGHT, 0.75, 0.9);
  }
  // periscope with its head looking forward, and a shorter antenna
  const rod = (n, x, y0, y1, z, col) => {
    for (let i = 0; i < n; i++) {
      const t = R() * TAU;
      o.add(
        x + 0.011 * Math.cos(t),
        y0 + R() * (y1 - y0),
        z + 0.011 * Math.sin(t),
        Math.cos(t) * 0.3,
        0.2,
        0.95,
        col,
        1,
        1,
      );
    }
  };
  rod(N(0.0085), 0.03, 0.66, 0.96, 0, MIST);
  rod(N(0.004), -0.15, 0.66, 0.86, 0, LIGHT);
  for (let i = 0; i < N(0.0045); i++) {
    const t = R() * TAU;
    o.add(0.02 + R() * 0.1, 0.955 + 0.02 * Math.cos(t), 0.02 * Math.sin(t), 0, 0.3, 0.95, MIST, 1, 1);
  }
  // skids on struts
  for (const z of [-0.27, 0.27]) {
    for (let i = 0; i < N(0.03); i++) {
      const t = R() * TAU;
      const x = -0.68 + R() * 1.2;
      const up = x > 0.36 ? ((x - 0.36) / 0.16) ** 2 * 0.07 : 0; // the front end curls up
      o.add(x, -0.52 + up + 0.032 * Math.cos(t), z + 0.032 * Math.sin(t), 0, Math.cos(t), Math.sin(t), TURQ, 1, 1);
    }
    for (const x of [-0.46, 0.24])
      for (let i = 0; i < N(0.0045); i++) {
        const h = R();
        o.add(x + (R() - 0.5) * 0.02, -0.5 + h * 0.18, z * (1 - 0.12 * h), 0, 0, Math.sign(z), LIGHT, 0.95, 0.95);
      }
  }
  // cross fins: swept plates with bright edges
  for (const [ay, az] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    const plate = (n, edge) => {
      for (let i = 0; i < n; i++) {
        let u = R();
        let v = R();
        if (edge) {
          const e = R();
          if (e < 0.4) v = 0;
          else if (e < 0.7) v = 1;
          else u = 1;
        }
        const span = 0.12 + u * 0.36;
        const x = -1.12 + 0.02 * u + v * (0.3 - 0.13 * u);
        o.add(
          x,
          ay * span,
          az * span,
          0,
          az ? 0.75 : 0.1,
          ay ? 0.95 : 0.55,
          edge ? MIST : TURQ,
          edge ? 1 : 0.62,
          edge ? 1.05 : 0.95,
        );
      }
    };
    plate(N(0.013), false);
    plate(N(0.009), true);
  }
  // thruster: shroud with two bright rims, struts, and a propeller (negative size = the shader spins it)
  for (let i = 0; i < N(0.034); i++) {
    const t = R() * TAU;
    const rim = R();
    const x = rim < 0.33 ? -1.2 : rim < 0.6 ? -1.33 : -1.33 + R() * 0.13;
    o.add(
      x,
      0.235 * Math.cos(t),
      0.235 * Math.sin(t),
      0,
      Math.cos(t),
      Math.sin(t),
      rim < 0.6 ? LIGHT : TURQ,
      rim < 0.6 ? 1 : 0.8,
      1,
    );
  }
  for (let k = 0; k < 4; k++)
    for (let i = 0; i < N(0.0022); i++) {
      const r = 0.05 + R() * 0.185;
      const t = (k + 0.5) * (Math.PI / 2);
      o.add(-1.18, r * Math.cos(t), r * Math.sin(t), -0.5, 0.2, 0.8, MIST, 0.8, 0.95);
    }
  for (let k = 0; k < 3; k++)
    for (let i = 0; i < N(0.0055); i++) {
      const r = 0.03 + R() * 0.175;
      const t = (TAU * k) / 3 + (R() - 0.5) * 0.75 * (r / 0.2);
      o.add(-1.27 + 0.03 * Math.sin(t * 3), r * Math.cos(t), r * Math.sin(t), -0.6, 0.2, 0.8, MIST, 0.95, -1);
    }
  // portholes: coral rings with a soft glow, three on each side
  for (const z of [-1, 1])
    for (const x of [0.13, -0.09, -0.31]) {
      for (let i = 0; i < N(0.0062); i++) {
        const t = R() * TAU;
        const glow = i % 3 === 0;
        const r = glow ? 0.052 * Math.sqrt(R()) : 0.062 + (R() - 0.5) * 0.008;
        const y = 0.07 + r * Math.sin(t);
        o.add(x + r * Math.cos(t), y, z * (Math.sqrt(0.16 - y * y) + 0.006), 0, 0.2, z, CORAL, glow ? 0.75 : 1, 1.15);
      }
    }
  // two bow lamps under the nose
  for (const z of [-0.13, 0.13])
    for (let i = 0; i < N(0.0075); i++) {
      const t = R() * TAU;
      const r = 0.034 * R() ** 0.5 + (i % 5 === 0 ? 0.045 * R() : 0);
      o.add(
        0.87 + (R() - 0.5) * 1.6 * r,
        -0.24 + r * Math.sin(t),
        z + r * Math.cos(t),
        0.9,
        0,
        0.45,
        CORAL,
        i % 5 === 0 ? 0.6 : 1,
        1.2,
      );
    }
  // the rest: the hull's skin, evenly spread (low-discrepancy sequence, weighted by the radius)
  for (let k = 1; o.i < count; k++) {
    const x = HULL_BACK + ((0.5 + k * 0.7548776662) % 1) * (HULL_FRONT - HULL_BACK);
    if (R() > (hullR(x) + 0.03) / 0.43) continue;
    const t = TAU * ((0.5 + k * 0.569840291) % 1);
    const nose = x > 0.5;
    hullPoint(
      x + (R() - 0.5) * 0.01,
      t + (R() - 0.5) * 0.02,
      nose ? LIGHT : k % 5 === 0 ? TURQ : MIST,
      nose ? 0.6 : 0.72,
      0.95,
    );
  }
  return o;
}

// ---------- Shapes from the logo files ----------
// The stacked logo is a straight copy of brand/logo/deepcurrent-big-stacked-on-dark.svg; its own viewBox
// (0 0 898.22 641.5 since the B0 fix) holds the whole "p", so the box is read from the file.
const LOGO_BOX = logoSvg
  .match(/viewBox="([^"]+)"/)[1]
  .trim()
  .split(/[\s,]+/)
  .map(Number);
const EMBLEM_END = 470; // SVG units: the emblem (arcs + seahorse) ends here and the name begins
const SEA_BOX = [-1.6, 0.3, 62.6, 100.3]; // the seahorse alone (its file leaves room for the arcs)
export const LOGO_ASPECT = LOGO_BOX[2] / LOGO_BOX[3];
export const SEA_ASPECT = SEA_BOX[2] / SEA_BOX[3];

async function raster(svg, box, width) {
  const w = Math.round(width);
  const h = Math.round((width * box[3]) / box[2]);
  const text = svg.replace(
    /viewBox="[^"]*" width="[^"]*" height="[^"]*"/,
    `viewBox="${box.join(' ')}" width="${w}" height="${h}"`,
  );
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  return { w, h, d: ctx.getImageData(0, 0, w, h).data };
}

// Fill `n` dots evenly inside the drawing (rows y0..y1), a share of them on the outline.
function fill({ w, h, d }, n, y0, y1, edgeShare, R, test, put) {
  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 127 && test((y * w + x) * 4);
  const edges = [];
  for (let y = y0; y < y1; y++)
    for (let x = 0; x < w; x++)
      if (inside(x, y) && !(inside(x - 1, y) && inside(x + 1, y) && inside(x, y - 1) && inside(x, y + 1)))
        edges.push(x, y);
  const m = Math.min(Math.round(n * edgeShare), edges.length / 2);
  for (let i = 0; i < m; i++) {
    const j = Math.floor(((i + R()) * edges.length) / 2 / m) * 2;
    put(edges[j] + 0.5, edges[j + 1] + 0.5, true);
  }
  let left = n - m;
  let area = 0; // shake each dot by up to half a gap, or the even spread shows as hatching
  for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) if (inside(x, y)) area += 1;
  const gap = Math.sqrt(area / Math.max(1, left));
  for (let k = 1; left > 0 && k < n * 400; k++) {
    const x = ((0.5 + k * 0.7548776662) % 1) * w + (R() - 0.5) * gap;
    const y = y0 + ((0.5 + k * 0.569840291) % 1) * (y1 - y0) + (R() - 0.5) * gap;
    if (!inside(Math.floor(x), Math.floor(y))) continue;
    put(x, y, false);
    left -= 1;
  }
  while (left > 0) {
    put(edges[0], edges[1], true);
    left -= 1;
  } // never happens with the real files; keeps the counts equal
}

// Seahorse: height 1, centred. The flat L5 outline is inflated by its distance to the edge, so it has volume.
export async function seahorse(count) {
  const R = random(5);
  const img = await raster(seahorseSvg, SEA_BOX, 230);
  const { w, h, d } = img;
  const dist = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) dist[i] = d[i * 4 + 3] > 127 ? 1e3 : 0;
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : dist[y * w + x]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (dist[i])
        dist[i] = Math.min(
          dist[i],
          at(x - 1, y) + 1,
          at(x, y - 1) + 1,
          at(x - 1, y - 1) + 1.41,
          at(x + 1, y - 1) + 1.41,
        );
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (dist[i])
        dist[i] = Math.min(
          dist[i],
          at(x + 1, y) + 1,
          at(x, y + 1) + 1,
          at(x + 1, y + 1) + 1.41,
          at(x - 1, y + 1) + 1.41,
        );
    }
  const o = shape(count);
  fill(
    img,
    count,
    0,
    h,
    0.3,
    R,
    () => true,
    (x, y, edge) => {
      const X = Math.floor(x);
      const Y = Math.floor(y);
      const e = Math.min(at(X, Y), 34);
      const gx = at(X + 3, Y) - at(X - 3, Y);
      const gy = at(X, Y + 3) - at(X, Y - 3);
      const bulge = Math.min(1, e / 26);
      const nz = Math.sqrt(1 - (1 - bulge) ** 2);
      const g = Math.hypot(gx, gy) || 1;
      const side = R() < 0.72 ? 1 : -1; // most dots on the near side
      const z = side * 0.085 * Math.sqrt(Math.max(0, 1 - (1 - bulge) ** 2));
      const col = edge ? SEA.edge : R() < 0.24 ? SEA.accent : SEA.body; // same R() calls as before, so the dots stay in place
      // Turquoise is darker than the mist-100 these dots had before C1 (body alpha 0.62, sizes 1.05 / 0.95), so the body dots are
      // more opaque and all dots slightly larger. Keep the body alpha under 0.95: above it the shaders treat a dot as outline.
      o.add(
        (x - w / 2) / h + (R() - 0.5) * 0.002,
        (h / 2 - y) / h + (R() - 0.5) * 0.002,
        edge ? 0 : z,
        (-gx / g) * (1 - nz),
        (gy / g) * (1 - nz),
        side * Math.max(0.05, nz),
        col,
        edge ? 1 : 0.92,
        edge ? 1.3 : 1.1,
      );
    },
  );
  return o;
}

// Stacked logo: width 1, centred. More than half of the dots go to the name, so the letters are close to solid.
export async function logo(count, scale) {
  const R = random(3);
  const img = await raster(logoSvg, LOGO_BOX, LOGO_BOX[2] * scale);
  const { w, h, d } = img;
  const split = Math.round((EMBLEM_END / LOGO_BOX[3]) * h);
  const o = shape(count);
  const put = (alphaFill, size) => (x, y, edge) => {
    const i = (Math.floor(y) * w + Math.floor(x)) * 4;
    const turq = d[i] < 140;
    const col = turq ? LOGO.arcs : y < split ? LOGO.emblem : LOGO.name;
    o.add((x - w / 2) / w, (h / 2 - y) / w, turq ? 0.001 : 0, 0, 0, 1, col, edge ? 1 : alphaFill, size);
  };
  const arcs = Math.round(count * 0.09);
  const text = Math.round(count * 0.6);
  fill(img, arcs, 0, split, 0.35, R, (i) => d[i] < 140, put(0.95, 1));
  fill(img, text, split, h, 0.3, R, () => true, put(1, 1));
  fill(img, count - arcs - text, 0, split, 0.4, R, (i) => d[i] >= 140, put(0.6, 1));
  return o;
}

// Dot k of one shape should travel to a nearby dot of the next one: order every shape by columns (x), then by height,
// so equal ranks sit in similar places and the morph flows instead of exploding. Same shuffle for all three afterwards.
export function order(o) {
  const n = o.max;
  const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => o.p[a * 3] - o.p[b * 3]);
  const col = Math.ceil(n / 48);
  const out = new Uint32Array(n);
  for (let k = 0; k * col < n; k++)
    out.set(
      idx.slice(k * col, (k + 1) * col).sort((a, b) => o.p[a * 3 + 1] - o.p[b * 3 + 1]),
      k * col,
    );
  return out;
}

export function shuffled(n) {
  const R = random(11);
  const a = new Uint32Array(n);
  for (let i = 0; i < n; i++) a[i] = i;
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(R() * (i + 1));
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}
