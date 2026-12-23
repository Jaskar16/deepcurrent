// Reads the approved wording list: a Markdown file with tables "No | Where | Text now | My suggestion | Why".
// Only the final text of a row counts, never the replaced one: the suggestion, or "Text now" where the suggestion says "keep".
// A suggestion that names only the changed words is put into the row's full text.
import fs from 'node:fs';

// markdown marks out; the closing quote is always “
const plain = (s) => s.replace(/[*`_]/g, '').replace(/”/g, '“').replace(/\s+/g, ' ').trim();
// "Module 3: … Module 4: …" (alt texts): module 3's half
const module3 = (s) => /\*\*Module 3:\*\* (.*?)(?= \*\*Module 4:\*\*|$)/.exec(s)?.[1] ?? s;

// The part goes where its first and last words stand in the text: "filmib jääalust elu" replaces "filmib jää alust elu".
function putInto(text, part) {
  const words = part.split(' ');
  for (let k = words.length - 1; k > 0; k--) {
    const start = text.indexOf(words.slice(0, k).join(' ') + ' ');
    if (start < 0) continue;
    for (let j = k; j < words.length; j++) {
      const tail = words.slice(j).join(' ');
      const end = text.indexOf(' ' + tail, start + words.slice(0, k).join(' ').length);
      if (end >= 0) return text.slice(0, start) + part + text.slice(end + 1 + tail.length);
    }
  }
  return null;
}

function finals(now, sug) {
  if (sug === 'keep') return [plain(module3(now))];
  if (/^Module 3's text/.test(sug)) return [plain(module3(now))];
  if (/leave out the bold/.test(sug)) return [plain(now), plain(now.replace(/\*\*[^*]+\*\* ?/g, ''))];
  if (sug.startsWith('Coordinates: ')) return [now.replace(/ · [^·]*$/, ` · ${plain(sug.slice(13))}`)];
  const part = /^Only [^:]*: ["“](.*)["”]$/.exec(sug);
  if (part) return [putInto(plain(now), plain(part[1].replace(/^…/, '')))];
  return [plain(sug.replace(/^(Your approved text in both|In both): /, ''))];
}

// → [{ no, where, changed, finals: [text, …] }]
export function readWordingList(file) {
  const rows = [];
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const c = line.split('|').map((s) => s.trim());
    if (c.length !== 7 || !/^\d+$/.test(c[1])) continue;
    const row = { no: Number(c[1]), where: c[2], changed: c[4] !== 'keep', finals: finals(c[3], c[4]) };
    if (row.finals.some((t) => !t)) throw new Error(`Row ${row.no} of the wording list could not be read`);
    rows.push(row);
  }
  if (!rows.length) throw new Error(`No wording rows in ${file}`);
  return rows;
}

// Each separate text of the rows: "Eelmine · Järgmine" is two.
export const pieces = (rows) => rows.flatMap((r) => r.finals.flatMap((t) => [t, ...t.split(/ · /)]));
