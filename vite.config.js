// DeepCurrent moodul 3: Vite multi-page build.
// Header, footer and repeated blocks are Handlebars partials (src/partials), filled at build time
// from src/data/expeditions.json, so the built HTML is plain static HTML (no runtime templating).
import { resolve, dirname } from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { defineConfig } from 'vite';
import handlebars from 'vite-plugin-handlebars';
import { FontaineTransform } from 'fontaine';
import { depthPercent, zoneOf, ZONES } from './src/js/depth.js';

const root = dirname(fileURLToPath(import.meta.url));
const readJson = (p) => JSON.parse(readFileSync(resolve(root, p), 'utf8'));

const expeditions = readJson('src/data/expeditions.json');
const approval = readJson('src/content/APPROVAL.json');
// Alt texts: unchanged copy of moodul2/alt-tekstid.json (so moodul3 builds on its own).
const altTexts = readJson('src/data/alt-tekstid.json').alt;

const MONTHS = ['jaanuar', 'veebruar', 'märts', 'aprill', 'mai', 'juuni', 'juuli', 'august', 'september', 'oktoober', 'november', 'detsember'];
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

// Slider lines (copy-et.md, Avaleht > Slaider "Populaarsed"), keyed by slug.
const SLIDE_TEXT = {
  'mustad-suitsetajad': 'Kuum mineraalirikas vesi ja elu, mis ei vaja päikest.',
  'kermadeci-suvik': `Maandur laskub 9${NBSP}800 meetri sügavusele.`,
  'hawaii-sugavrifid': 'Ainus reis, kus laskud ise allveesõidukiga.',
  'porcupine-suvatasandik': 'Lühike ja rahulik reis peaaegu viie kilomeetri sügavuse põhja kohale.',
};

const withView = (e) => ({
  ...e,
  depthText: num(e.sugavus_m),
  priceText: num(e.hind_eur),
  dateText: dateRange(e.algus, e.lopp),
  depthPct: depthPercent(e.sugavus_m).toFixed(2),
  zoneName: zoneOf(e.sugavus_m).name,
  image: e.pildid[0],
  slideText: SLIDE_TEXT[e.slug] ?? '',
});

const site = {
  featured: expeditions.filter((e) => e.featured).map(withView),
  popular: expeditions.filter((e) => e.popular).map(withView),
  zones: ZONES.map((z) => ({ ...z, fromText: num(z.from), pct: depthPercent(z.from).toFixed(2) })),
  popularCount: expeditions.filter((e) => e.popular).length,
};

// Build-time reminder: the copy and the logo are drafts until Jaskar approves them.
function approvalWarning() {
  return {
    name: 'deepcurrent-approval-warning',
    buildStart() {
      const open = [];
      if (!approval.copyApproved) open.push('copy-et.md text is an UNAPPROVED draft (copyApproved: false)');
      if (!approval.logoFinal) open.push('the logo is the FALLBACK placeholder (logoFinal: false)');
      if (open.length) {
        this.warn(`\n\n  !! DeepCurrent APPROVAL.json: ${open.join('; ')}.\n  !! Not ready to package. Flip the flags in src/content/APPROVAL.json only after Jaskar's yes.\n`);
      }
    },
  };
}

export default defineConfig({
  appType: 'mpa',
  build: {
    rollupOptions: {
      input: {
        main: resolve(root, 'index.html'),
      },
    },
  },
  plugins: [
    approvalWarning(),
    handlebars({
      partialDirectory: resolve(root, 'src/partials'),
      context: () => ({ site }),
      helpers: {
        eq: (a, b) => a === b,
        inc: (i) => i + 1,
        num,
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
