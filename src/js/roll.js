// DeepCurrent moodul 3 (M3-G7): a price rolls to its new value like a counter (/registreerimine/, the two totals).
// The element itself gets its final text at once: layout, screen readers and tests never see anything else. For 360 ms it is
// only invisible (opacity 0), and an aria-hidden copy of it, laid exactly on top, shows a strip 0-9 for every digit.
// - Every character is placed where the browser draws it in the real text, so the copy can't move the layout and nothing
//   jumps when it goes. Ones roll to ones, tens to tens; a digit that wasn't there comes from an empty place.
// - A new value in the middle of a roll starts from what is drawn at that moment and always ends on the last value.
// - No roll to or from "–" as a text, under reduced motion, or while the element isn't shown.
const TIMING = { duration: 360, easing: 'cubic-bezier(0.2, 0, 0, 1)', fill: 'both' };
// Row 0 is the empty place, digit d is row d + 1. WebKit draws a digit that stands alone in a word without the equal-width
// figures, so a digit with neighbours gets an invisible word joiner in its row, and a lone one ("6 900") gets none.
const strip09 = (end) => ['\u00A0', ...'0123456789'].map((d) => d + end).join('\n');
const STRIP = strip09('\u2060');
const STRIP_LONE = strip09('');
const running = new WeakMap();

// where every visible character of the text is drawn: digits by place (0 = ones), other signs by themselves
function marks(el) {
  const text = el.firstChild?.data ?? '';
  const range = document.createRange();
  const out = new Map();
  let place = text.replace(/\D/g, '').length;
  [...text].forEach((ch, i) => {
    if (/\s/.test(ch)) return;
    range.setStart(el.firstChild, i);
    range.setEnd(el.firstChild, i + 1);
    const r = range.getBoundingClientRect();
    const digit = /\d/.test(ch);
    if (digit) place -= 1;
    const lone = digit && !/\d/.test((text[i - 1] ?? '') + (text[i + 1] ?? ''));
    out.set(digit ? place : ch, {
      ch,
      digit,
      lone,
      row: digit ? Number(ch) + 1 : 0,
      x: r.left,
      top: r.top,
      height: r.height,
    });
  });
  return out;
}

// the same, but in the middle of a roll
function marksNow(run) {
  const left = run.layer.getBoundingClientRect().left;
  return new Map(
    run.cells.map(({ key, cell, strip, x, digit, height }) => [
      key,
      {
        digit,
        x: left + x + new DOMMatrix(getComputedStyle(cell).transform).e,
        row: strip ? -new DOMMatrix(getComputedStyle(strip).transform).f / height : 0,
      },
    ]),
  );
}

function stop(el) {
  const run = running.get(el);
  if (!run) return;
  running.delete(el);
  clearTimeout(run.timer);
  run.layer.remove();
  el.classList.remove('is-rolling');
}

export function rollTo(el, text) {
  if (el.textContent === text) return;
  const can =
    el.animate &&
    el.getClientRects().length &&
    /\d/.test(text) &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const run = running.get(el);
  const before = can ? (run ? marksNow(run) : marks(el)) : null;
  stop(el);
  el.textContent = text;
  if (!can) return;

  const after = marks(el);
  const layer = el.cloneNode(false);
  [...layer.attributes].forEach((a) => {
    if (a.name !== 'class') layer.removeAttribute(a.name);
  });
  layer.classList.add('roll');
  layer.setAttribute('aria-hidden', 'true');
  el.after(layer);
  const box = layer.getBoundingClientRect();
  const first = after.values().next().value;
  const height = Math.ceil(first.height); // whole pixels: every row of the strip is exactly this high in every browser
  // the ones show how far the whole number shifted (left-aligned text grows to the right)
  const shift = before.has(0) ? before.get(0).x - after.get(0).x : 0;
  const cells = [];
  new Set([...after.keys(), ...before.keys()]).forEach((key) => {
    const a = after.get(key);
    const b = before.get(key);
    const digit = (a || b).digit;
    if (!a && !digit) return; // a sign that is gone ("–")
    const x = (a ? a.x : b.x - shift) - box.left;
    const cell = document.createElement('span');
    cell.className = 'roll__cell';
    Object.assign(cell.style, {
      left: `${x}px`,
      top: `${first.top - (height - first.height) / 2 - box.top}px`,
      height: `${height}px`,
      lineHeight: `${height}px`,
    });
    let strip;
    if (digit) {
      strip = document.createElement('span');
      strip.className = 'roll__strip';
      strip.textContent = a?.lone ? STRIP_LONE : STRIP;
      strip.animate(
        [
          { transform: `translateY(${-(b ? b.row : 0) * height}px)` },
          { transform: `translateY(${-(a ? a.row : 0) * height}px)` },
        ],
        TIMING,
      );
      cell.append(strip);
    } else {
      cell.textContent = a.ch;
    }
    const dx = b ? b.x - box.left - x : shift;
    if (Math.abs(dx) > 0.5) cell.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], TIMING);
    layer.append(cell);
    cells.push({ key, cell, strip, x, digit, height });
  });
  el.classList.add('is-rolling');
  running.set(el, { layer, cells, timer: setTimeout(() => stop(el), TIMING.duration + 20) });
}
