// Lighthouse for every page type, mobile and desktop, median of 3 (Home mobile: median of 5).
// node tools/lighthouse.mjs            -> results/lighthouse/
// node tools/lighthouse.mjs --final    -> also writes the median run per page to ../lighthouse/final/
// node lib/run-m4.mjs lighthouse.mjs  -> module 4 in production mode, results/lighthouse-m4/ (M4_GZIP=0: no compression)
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { BASE_URL, M4_DIR, OWN_SERVER, PORT, SITE_DIR, TARGET } from '../lib/env.mjs';
import { serve } from '../lib/server.mjs';
import { startM4 } from '../lib/m4.mjs';
import { expeditions } from '../lib/site.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const M4 = TARGET === 'm4';
const out = path.join(root, 'results', M4 ? 'lighthouse-m4' : 'lighthouse');
mkdirSync(out, { recursive: true });

const pages = {
  home: '/',
  list: '/ekspeditsioonid/',
  detail: `/ekspeditsioonid/${expeditions[0].slug}/`,
  contact: '/kontakt/',
  register: '/registreerimine/',
  // module 4 answers an unknown address with status 404, which Lighthouse does not score
  ...(M4 ? { login: '/admin/login' } : { notfound: '/404.html' }),
};
const KEYS = ['performance', 'accessibility', 'best-practices', 'seo'];
const only = process.env.ONLY?.split(',');

const compress = process.env.M4_GZIP !== '0';
const server = !OWN_SERVER ? null : M4 ? await startM4({ port: PORT, compress }) : await serve();
const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
const cli = path.join(root, 'node_modules', 'lighthouse', 'cli', 'index.js');

// the server runs in this process, so Lighthouse must not block it
const { execFile } = await import('node:child_process');
const { promisify } = await import('node:util');
const run = promisify(execFile);

const rows = [];
let version = '';
for (const [name, url] of Object.entries(pages)) {
  for (const device of ['mobile', 'desktop']) {
    const key = `${name}-${device}`;
    if (only && !only.includes(key)) continue;
    const times = key === 'home-mobile' ? 5 : 3;
    const results = [];
    for (let i = 1; i <= times; i++) {
      const base = path.join(out, `${key}-${i}`);
      const args = [
        cli,
        BASE_URL + url,
        '--quiet',
        `--chrome-flags=--headless=new${M4 ? ' --ignore-certificate-errors' : ''}`,
        '--output=json',
        '--output=html',
      ];
      if (device === 'desktop') args.push('--preset=desktop');
      args.push(`--output-path=${base}`);
      try {
        await run(process.execPath, args, {
          env: { ...process.env, CHROME_PATH: process.env.CHROME_PATH || chromium.executablePath() },
          maxBuffer: 1e8,
        });
      } catch (e) {
        // on Windows Chrome's temporary folder sometimes cannot be removed after a finished run
        if (!/EPERM/.test(String(e.stderr))) throw e;
      }
      const report = JSON.parse(readFileSync(`${base}.report.json`, 'utf8'));
      version = report.lighthouseVersion;
      results.push({
        base,
        scores: KEYS.map((k) => Math.round(report.categories[k].score * 100)),
        lcp: report.audits['largest-contentful-paint'].numericValue,
        tbt: report.audits['total-blocking-time'].numericValue,
        cls: report.audits['cumulative-layout-shift'].numericValue,
      });
    }
    const row = {
      key,
      scores: KEYS.map((_, k) => median(results.map((r) => r.scores[k]))),
      lcp: Math.round(median(results.map((r) => r.lcp))),
      tbt: Math.round(median(results.map((r) => r.tbt))),
      cls: median(results.map((r) => r.cls)).toFixed(3),
      performanceRuns: results.map((r) => r.scores[0]),
    };
    rows.push(row);
    console.log(
      `${key}: ${row.scores.join('/')} LCP ${row.lcp} ms TBT ${row.tbt} ms CLS ${row.cls} runs ${row.performanceRuns}`,
    );
    // the run closest to the median performance stands for the page
    row.medianRun = results.reduce((a, b) =>
      Math.abs(b.scores[0] - row.scores[0]) + Math.abs(b.lcp - row.lcp) / 1e5 <
      Math.abs(a.scores[0] - row.scores[0]) + Math.abs(a.lcp - row.lcp) / 1e5
        ? b
        : a,
    ).base;
  }
}
if (M4) await server?.stop();
else server?.close();

const commit = execSync('git rev-parse --short HEAD', { cwd: M4 ? M4_DIR : SITE_DIR })
  .toString()
  .trim();
const summary = [
  '# Lighthouse',
  '',
  `Commit ${commit}, ${new Date().toISOString().slice(0, 10)}, Lighthouse ${version}. Median of 3 (Home mobile: 5).`,
  '',
  '| Page | Performance | Accessibility | Best practices | SEO | LCP ms | TBT ms | CLS |',
  '|---|---|---|---|---|---|---|---|',
  ...rows.map((r) => `| ${r.key} | ${r.scores.join(' | ')} | ${r.lcp} | ${r.tbt} | ${r.cls} |`),
  '',
  'The 404 page has a low SEO score on purpose: it says noindex.',
  '',
].join('\n');
writeFileSync(path.join(out, 'SUMMARY.md'), summary);

const failed = rows.flatMap((r) =>
  r.scores
    .map((s, k) => {
      // both say noindex on purpose
      if (/^(notfound|login)/.test(r.key) && KEYS[k] === 'seo') return null;
      const min = r.key === 'home-mobile' && k === 0 ? 92 : 90;
      return s < min ? `${r.key} ${KEYS[k]} ${s} < ${min}` : null;
    })
    .filter(Boolean),
);
// the hand-in set is module 3's
if (process.argv.includes('--final') && !M4) {
  const final = path.join(SITE_DIR, 'lighthouse', 'final');
  mkdirSync(final, { recursive: true });
  for (const r of rows.filter((x) => !x.key.startsWith('notfound'))) {
    for (const ext of ['json', 'html'])
      copyFileSync(`${r.medianRun}.report.${ext}`, path.join(final, `${r.key}.report.${ext}`));
  }
  writeFileSync(path.join(final, 'SUMMARY.md'), summary);
}
console.log(failed.length ? `BELOW TARGET: ${failed.join('; ')}` : 'all targets met');
process.exitCode = failed.length ? 1 : 0;
