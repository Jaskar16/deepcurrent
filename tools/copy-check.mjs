// Compares the built site with the copy file (a Markdown document with every text of the site).
// node tools/copy-check.mjs <dist folder> <copy file> [old strings file]   (any folder of saved pages works too)
// 1. No „…” quote (U+201D) and none of the old strings in the HTML, JS or CSS files.
// 2. Every visible string, title, meta description, alt and aria-label of every page, and every Estonian string in the form script,
//    is looked up in the copy file. What is not there word for word is listed: read that list, it is not an error by itself.
import fs from 'node:fs';
import path from 'node:path';
const [dist, copyFile, oldFile] = process.argv.slice(2);
const files = [];
(function walk(d) {
  for (const f of fs.readdirSync(d, { withFileTypes: true }))
    f.isDirectory() ? walk(path.join(d, f.name)) : files.push(path.join(d, f.name));
})(dist);
const dec = (s) =>
  s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
const norm = (s) =>
  dec(s)
    .replace(/[\u00A0\s]+/g, ' ')
    .trim();
// markdown marks out, one long line per paragraph
const copy = norm(fs.readFileSync(copyFile, 'utf8').replace(/[*`_]/g, ''));
const has = (s) => copy.includes(s);
let bad = 0;
// 1
const olds = oldFile ? fs.readFileSync(oldFile, 'utf8').split(/\r?\n/).filter(Boolean) : [];
const texts = files
  .filter((f) => /\.(html|js|css)$/.test(f))
  .map((f) => [path.relative(dist, f).replace(/\\/g, '/'), norm(fs.readFileSync(f, 'utf8'))]);
for (const o of ['”', ...olds]) {
  const hit = texts.filter(([, t]) => t.includes(o)).map(([f]) => f);
  if (hit.length) bad++;
  console.log(`${hit.length ? 'FAIL' : 'PASS'} old "${o}": ${hit.length} files ${hit.join(', ')}`);
}
// 2
const outside = new Map();
const add = (s, where) => {
  s = norm(s);
  if (!s || !/[a-zõäöüšž]{2}/i.test(s)) return;
  n++;
  if (!has(s)) (outside.get(s) ?? outside.set(s, new Set()).get(s)).add(where);
};
let n = 0;
for (const f of files.filter((x) => x.endsWith('.html'))) {
  const w = path.relative(dist, f).replace(/\\/g, '/');
  const h = fs
    .readFileSync(f, 'utf8')
    .replace(/<!--[\s\S]*?-->|<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<svg[\s\S]*?<\/svg>/g, '');
  for (const m of h.matchAll(
    /<title>([^<]*)|<meta name="description" content="([^"]*)"|\s(alt|aria-label|placeholder)="([^"]*)"/g,
  ))
    add(m[1] ?? m[2] ?? m[4], `${w}${m[3] ? ' ' + m[3] : m[1] ? ' title' : ' meta'}`);
  const body = h.slice(h.indexOf('<body')).replace(/<\/?(span|strong|em|a|b|i|time|abbr)\b[^>]*>/g, ''); // inline tags don't split a sentence
  for (const t of body.split(/<[^>]+>/)) add(t, w);
}
for (const f of files.filter((x) => /assets.main-.*\.js$/.test(x)))
  for (const m of fs.readFileSync(f, 'utf8').matchAll(/(["'`])((?:(?!\1)[^\\\n]|\\.){6,400})\1/g))
    if (/[õäöü]|^[A-ZÕÄÖÜ][a-z]+ [a-z]/.test(m[2]) && !/[{};=<>]|=>/.test(m[2].replace(/\$\{[^}]*\}/g, '')))
      add(m[2], 'script');
console.log(`\n${n} strings read, ${outside.size} different ones are not in the copy file word for word:`);
for (const [s, w] of [...outside].sort((a, b) => a[0].localeCompare(b[0], 'et')))
  console.log(`- ${s}  [${[...w].slice(0, 3).join('; ')}${w.size > 3 ? `; +${w.size - 3}` : ''}]`);
process.exitCode = bad ? 1 : 0;
