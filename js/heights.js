// Shelf heights: every section of an aisle has its shelves at its own heights.
// A section's shelves are listed from the top; `h` is the space above that shelf, up to the next one, in cm.
// `est` on a shelf = nobody has measured it yet: 'photo' = read off a photo, 'none' = not known, so the screen leaves
// it blank (h is then only for drawing). No DOM here.
import { P } from './data.js';

export const hOf = sh => sh.h || 34;
export const totalH = sec => sec.shelves.reduce((t, sh) => t + hOf(sh), 0);
const LOW = 4 * 2.54, HIGH = 250; // a space is at least 4 in
const STEP = 2.54 / 2;            // a dragged shelf moves in half inches
// The tallest product on a shelf, stacks included, sets how low its space can go.
export const needs = (sh, heightOf = id => P[id] ? P[id].h : 0) => Math.max(LOW, ...sh.blocks.map(b => heightOf(b.id) * (b.s || 1)));

// Eye-level shelves: the ones 30 to 50 in off the floor. GUESS, with a 6 in base unless `base` says how high the lowest shelf is. Even shelves get the usual 2nd and 3rd.
export function eyeOf(sec, base = 15.24) {
  let up = base;
  return sec.shelves.map((sh, i) => i).reverse().filter(i => { const at = up; up += hOf(sec.shelves[i]); return at >= 76.2 && at <= 127; });
}

// Move shelf i up or down by d cm (down is +). The space goes to or comes from the shelf below it, so the
// section stays as tall as it was. Stops where a product would no longer fit. The lowest shelf stays put.
export function moveShelf(sec, i, d, heightOf) {
  const a = sec.shelves[i], b = sec.shelves[i + 1];
  if (!a || !b) return false;
  const ha = hOf(a), hb = hOf(b), lo = Math.min(0, needs(a, heightOf) - ha), hi = Math.max(0, hb - needs(b, heightOf));
  const to = Math.max(lo, Math.min(hi, Math.round((ha + d) / STEP) * STEP - ha));
  if (Math.abs(to) < .01) return false;
  a.h = ha + to; b.h = hb - to;
  delete a.est; delete b.est;
  return true;
}
// Type the space above one shelf. The other spaces stay, so the section gets taller or lower.
// Returns the smallest height that works if the products on it need more, else 0.
export function setHeight(sec, i, h, heightOf) {
  const sh = sec.shelves[i], min = needs(sh, heightOf);
  if (h < min - .01) return min;
  sh.h = Math.min(HIGH, h); delete sh.est;
  return 0;
}
// A new shelf goes in the middle of the largest space it fits in.
export function addShelf(sec, heightOf) {
  let at = -1, room = 0;
  sec.shelves.forEach((sh, i) => { const h = hOf(sh), r = h - Math.max(h / 2, needs(sh, heightOf)); if (r >= LOW && r > room) { at = i; room = r; } });
  if (at < 0 || sec.shelves.length >= 12) return false;
  const sh = sec.shelves[at];
  sh.h = hOf(sh) - room; delete sh.est;
  sec.shelves.splice(at, 0, { h: room, blocks: [] });
  return true;
}
// Take an empty shelf out. Its space goes to the shelf below it. The lowest shelf is the base, so it stays.
export function dropShelf(sec, i) {
  const sh = sec.shelves[i], next = sec.shelves[i + 1];
  if (!next || sh.blocks.length) return false;
  next.h = hOf(next) + hOf(sh); delete next.est;
  sec.shelves.splice(i, 1);
  return true;
}
// Give other sections the shelves of this one. Sections whose products would not fit are left alone: returns how many.
export function copyHeights(from, list, heightOf) {
  let skipped = 0;
  list.forEach(sec => {
    if (sec === from) return;
    const next = from.shelves.map((sh, i) => ({ h: hOf(sh), blocks: sec.shelves[i] ? sec.shelves[i].blocks : [], ...(sh.est ? { est: sh.est } : {}) }));
    if (sec.shelves.slice(next.length).some(sh => sh.blocks.length) || next.some(sh => sh.blocks.length && needs(sh, heightOf) > sh.h + .01)) { skipped++; return; }
    sec.shelves = next;
  });
  return skipped;
}

// Once per store: the heights its aisles had until now came from one number for the whole aisle and nobody measured
// them, so they show as not known. The space itself stays as it was. The two stores that had their own heights before are left alone.
export function openHeights(st) {
  if (st.heights || st.plan && ['s4', 's5'].includes(st.id)) return false;
  st.aisles.forEach(a => Object.values(a.sides).flat().forEach(s => s.shelves.forEach(sh => { sh.est = sh.est || 'none'; })));
  return st.heights = true;
}
