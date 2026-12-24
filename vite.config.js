// Vite multi-page build.
// Header, footer and repeated blocks are Handlebars partials (src/partials), filled at build time
// from src/data/expeditions.json, so the built HTML is plain static HTML (no runtime templating).
import { resolve, dirname } from 'node:path';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { defineConfig } from 'vite';
import handlebars from 'vite-plugin-handlebars';
import { FontaineTransform } from 'fontaine';
import { depthPercent, zoneOf, zoneIndex, ZONES } from './src/js/depth.js';

const root = dirname(fileURLToPath(import.meta.url));
const readJson = (p) => JSON.parse(readFileSync(resolve(root, p), 'utf8'));

const expeditions = readJson('src/data/expeditions.json');
const approval = readJson('src/content/APPROVAL.json');
// Alt texts: unchanged copy of moodul2/alt-tekstid.json (so moodul3 builds on its own).
const altTexts = readJson('src/data/alt-tekstid.json').alt;

const MONTHS = [
  'jaanuar',
  'veebruar',
  'märts',
  'aprill',
  'mai',
  'juuni',
  'juuli',
  'august',
  'september',
  'oktoober',
  'november',
  'detsember',
];
const NBSP = '\u00A0';

// 2300 -> "2 300" (Estonian thousands separator, no-break space so a number never splits)
const num = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);

// "2027-06-08", "2027-06-21" -> "8.–21. juuni 2027"
function dateRange(a, b) {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  if (y1 === y2 && m1 === m2) return `${d1}.–${d2}.${NBSP}${MONTHS[m2 - 1]} ${y2}`;
  if (y1 === y2) return `${d1}.${NBSP}${MONTHS[m1 - 1]} – ${d2}.${NBSP}${MONTHS[m2 - 1]} ${y2}`;
  return `${d1}.${NBSP}${MONTHS[m1 - 1]} ${y1} – ${d2}.${NBSP}${MONTHS[m2 - 1]} ${y2}`;
}

// One line per slide of the "Populaarsed" slider on Home, keyed by slug.
const SLIDE_TEXT = {
  'mustad-suitsetajad': 'Kuum mineraalirikas vesi ja elu, mis ei vaja päikest.',
  'kermadeci-suvik': `Maandur laskub 9${NBSP}800 meetri sügavusele.`,
  'hawaii-sugavrifid': 'Ainus reis, kus laskud ise allveesõidukiga.',
  'porcupine-suvatasandik': 'Lühike ja rahulik reis ookeanipõhja kohale, peaaegu viie kilomeetri sügavusele.',
};

// Filter keys (URL query values) for /ekspeditsioonid/.
// "kuni" includes the limit (<=), "üle 4 000" = > 4 000.
const slugify = (t) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const DEPTH_BANDS = [
  { key: 'kuni-1000', label: `Kuni 1${NBSP}000 m`, test: (m) => m <= 1000 },
  { key: '1000-4000', label: `1${NBSP}000–4${NBSP}000 m`, test: (m) => m > 1000 && m <= 4000 },
  { key: 'ule-4000', label: `Üle 4${NBSP}000 m`, test: (m) => m > 4000 },
];
const DAY_BANDS = [
  { key: 'kuni-10', label: 'Kuni 10 päeva', test: (d) => d <= 10 },
  { key: '11-14', label: '11–14 päeva', test: (d) => d >= 11 && d <= 14 },
  { key: '15-ja-rohkem', label: '15 päeva ja rohkem', test: (d) => d >= 15 },
];
const seatsText = (n) => (n === 0 ? 'Kohad on täis' : n === 1 ? '1 vaba koht' : `${n} vaba kohta`);

// "2 300 meetri" and "480 km" never split across lines: the space inside a number and before "km" becomes a no-break space
const keepNumbers = (t) => t.replace(/(\d) (\d{3})(?!\d)/g, `$1${NBSP}$2`).replace(/(\d) km\b/g, `$1${NBSP}km`);

const withView = (e) => {
  const z = zoneOf(e.sugavus_m);
  return {
    ...e,
    asukoht: keepNumbers(e.asukoht),
    luhikirjeldus: keepNumbers(e.luhikirjeldus),
    kirjeldus: keepNumbers(e.kirjeldus),
    depthText: num(e.sugavus_m),
    priceText: num(e.hind_eur),
    dateText: dateRange(e.algus, e.lopp),
    depthPct: depthPercent(e.sugavus_m).toFixed(2),
    zoneName: z.name,
    zoneLine: z.line,
    zoneIdx: zoneIndex(e.sugavus_m),
    image: e.pildid[0],
    slideText: SLIDE_TEXT[e.slug] ?? '',
    seatsText: seatsText(e.kohti_vabu),
    full: e.kohti_vabu === 0,
    catKey: slugify(e.kategooria),
    oceanKey: slugify(e.ookean),
    depthKey: DEPTH_BANDS.find((b) => b.test(e.sugavus_m)).key,
    daysKey: DAY_BANDS.find((b) => b.test(e.kestus_paeva)).key,
    images: e.pildid.map((name, i) => ({ name, n: i + 1, total: e.pildid.length, first: i === 0 })),
    polar: e.kategooria === 'Polaarmeri',
  };
};

const all = expeditions.map(withView).sort((a, b) => a.algus.localeCompare(b.algus));
const countBy = (key, value) => all.filter((e) => e[key] === value).length;
const unique = (arr) => [...new Set(arr)];

const site = {
  featured: expeditions.filter((e) => e.featured).map(withView),
  popular: expeditions.filter((e) => e.popular).map(withView),
  all,
  total: all.length,
  categories: unique(expeditions.map((e) => e.kategooria)).map((name) => ({ name, key: slugify(name) })),
  oceans: unique(expeditions.map((e) => e.ookean))
    .map((name) => ({ name, key: slugify(name), count: countBy('ookean', name) }))
    .sort((a, b) => b.count - a.count),
  depthBands: DEPTH_BANDS.map((b) => ({ ...b, count: all.filter((e) => e.depthKey === b.key).length })),
  dayBands: DAY_BANDS.map((b) => ({ ...b, count: all.filter((e) => e.daysKey === b.key).length })),
  zones: ZONES.map((z) => ({ ...z, fromText: num(z.from), pct: depthPercent(z.from).toFixed(2) })),
  popularCount: expeditions.filter((e) => e.popular).length,
};

// Detail pages: one HTML per slug, generated from src/pages/expedition.html at config load
// (ekspeditsioonid/<slug>/index.html, git-ignored). The Handlebars context gives each one its expedition.
const detailTemplate = readFileSync(resolve(root, 'src/pages/expedition.html'), 'utf8');
const detailInputs = {};
for (const e of all) {
  const dir = resolve(root, 'ekspeditsioonid', e.slug);
  mkdirSync(dir, { recursive: true });
  const file = resolve(dir, 'index.html');
  writeFileSync(
    file,
    `<!-- GENERATED from src/pages/expedition.html by vite.config.js. Do not edit. -->\n${detailTemplate}`,
  );
  detailInputs[`exp-${e.slug}`] = file;
}

// "Vaata ka": the next three expeditions by date after this one (wrapping); each category has only one.
function related(e) {
  const i = all.findIndex((x) => x.slug === e.slug);
  return [1, 2, 3].map((k) => all[(i + k) % all.length]);
}

function contextFor(pagePath) {
  const m = /ekspeditsioonid\/([^/]+)\/index\.html$/.exec(pagePath || '');
  const page = m ? all.find((e) => e.slug === m[1]) : null;
  return { site, page, related: page ? related(page) : [] };
}

// Build-time reminder while a flag in src/content/APPROVAL.json is false.
function approvalWarning() {
  return {
    name: 'deepcurrent-approval-warning',
    buildStart() {
      const open = [];
      if (!approval.copyApproved) open.push('the texts (copyApproved: false)');
      if (!approval.logoFinal) open.push('the logo (logoFinal: false)');
      if (open.length) {
        this.warn(
          `\n\n  !! Not cleared yet: ${open.join('; ')}.\n  !! Not ready to package. Set the flags in src/content/APPROVAL.json to true once the owner has said yes.\n`,
        );
      }
    },
  };
}

// Vite puts the built stylesheet last in the head. Safari doesn't make a module script wait for a stylesheet, so the slider
// on Home could measure an unstyled page and start with the wrong buttons. An inline script does wait for the stylesheet
// above it, and module scripts run only after the whole page is read: the stylesheet goes above the first inline script
// after theme-color. Module 4 has the same order (scripts/assets.js there).
function stylesheetFirst() {
  return {
    name: 'deepcurrent-stylesheet-first',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, { path }) {
        const link = html.match(/\n[ \t]*<link rel="stylesheet"[^>]*>/)?.[0];
        const rest = html.replace(link, '');
        const from = rest.indexOf('<meta name="theme-color"');
        const script = from + rest.slice(from).search(/\n[ \t]*<script>/);
        if (!link || from === -1 || script < from)
          throw new Error(`No stylesheet or inline script in the head of ${path}`);
        return rest.slice(0, script) + link + rest.slice(script);
      },
    },
  };
}

// The site works from the root of a server ("/") unless the build gets another address: `vite build --base=/deepcurrent/`
// (npm run build:pages). Vite puts that base before pictures, fonts, styles and scripts. This adds it to what Vite leaves
// alone: page links, form targets, the two addresses in the photo script (photo-head.hbs) and the icons in the web manifest.
// With "/" it does nothing.
function basePath() {
  let base, outDir;
  const replaceIn = (text, from, to, where) => {
    if (!text.includes(from)) throw new Error(`Base path: "${from}" not found in ${where}`);
    return text.replaceAll(from, () => to);
  };
  return {
    name: 'deepcurrent-base-path',
    apply: 'build',
    configResolved(config) {
      base = config.base;
      outDir = resolve(config.root, config.build.outDir);
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, { path }) {
        if (base === '/') return html;
        const out = html.replace(/(<a\b[^>]*?\shref="|<form\b[^>]*?\saction=")\/(?!\/)/g, (_, before) => before + base);
        if (!out.includes('@view-transition')) return out;
        const inPattern = base.replace(/[/.]/g, '\\$&'); // "/" and "." inside the script's regular expression
        const linked = replaceIn(out, `a[href="/ekspeditsioonid/' +`, `a[href="${base}ekspeditsioonid/' +`, path);
        return replaceIn(linked, '/^\\/ekspeditsioonid', `/^${inPattern}ekspeditsioonid`, path);
      },
    },
    closeBundle() {
      if (base === '/') return;
      const file = resolve(outDir, 'site.webmanifest');
      writeFileSync(file, replaceIn(readFileSync(file, 'utf8'), '"src": "/', `"src": "${base}`, file));
    },
  };
}

export default defineConfig({
  appType: 'mpa',
  build: {
    rollupOptions: {
      input: {
        main: resolve(root, 'index.html'),
        expeditions: resolve(root, 'ekspeditsioonid/index.html'),
        contact: resolve(root, 'kontakt/index.html'),
        register: resolve(root, 'registreerimine/index.html'),
        notFound: resolve(root, '404.html'),
        ...detailInputs,
      },
    },
  },
  plugins: [
    approvalWarning(),
    stylesheetFirst(),
    basePath(),
    handlebars({
      partialDirectory: resolve(root, 'src/partials'),
      context: contextFor,
      helpers: {
        eq: (a, b) => a === b,
        inc: (i) => i + 1,
        alt: (key) => {
          if (!(key in altTexts)) throw new Error(`No alt text for ${key}`);
          return altTexts[key];
        },
      },
    }),
    FontaineTransform.vite({
      fallbacks: {
        Sora: ['Arial', 'Helvetica Neue', 'Helvetica'],
        'Hanken Grotesk': ['Arial', 'Helvetica Neue', 'Helvetica'],
      },
      resolvePath: (id) => pathToFileURL(resolve(root, 'public') + id),
    }),
  ],
});
