// Copy a planogram to shelves of another size, such as the big cooler of one store to the small one of another. No DOM here.
//  1. Every category keeps its share of the shelf space.
//  2. Not enough room in a category: more than 2 facings go down to 2, then the slowest sellers go to 1. The best third keeps 2. GUESS
//  3. Still not enough: the slowest sellers of that category stay off. Its best seller always goes along.
//  4. Everything stays in its order along the shelves and at its height, as far as the other shelves allow.
// Facings never go up: a bigger cooler gets the same products with room to spare.
import { P } from './data.js';
import { unitsOf } from './share.js';
import { wideOf } from './flow.js';

// The shelves that can be copied from or to: a unit of js/share.js, one side of an aisle or island at a time.
export function partsOf(st, scope) {
  return unitsOf(st, scope).flatMap(u => {
    const sides = /^(aisle|island)\//.test(u.id) ? [...new Set(u.secs.map(s => s.name[0]))] : [''];
    return sides.map(q => ({ id: u.id + (q && '/' + q), title: u.title + (q && ` · Side ${q}`), lies: !!u.lies, on: u.on, secs: q ? u.secs.filter(s => s.name[0] === q) : u.secs }));
  });
}
export const catOf = id => (P[id] ? P[id].sub || P[id].cat || '' : '');
const sum = (l, f) => l.reduce((t, x) => t + f(x), 0);
export const spaceOf = secs => sum(secs, s => sum(s.shelves, sh => wideOf(s, sh)));

// What stands on the shelves: [{ id, f, s, w, si, i, x }], x = cm from the start of the first section. A product in two spots is one, at its first spot.
export function itemsOn(secs) {
  const by = new Map();
  let start = 0;
  secs.forEach((sec, si) => {
    sec.shelves.forEach((sh, i) => { let x = start; sh.blocks.forEach(b => { const p = P[b.id], was = by.get(b.id); if (!p) return; if (was) was.f += b.f; else by.set(b.id, { id: b.id, f: b.f, s: b.s || 1, w: p.w, si, i, x }); x += p.w * b.f; }); });
    start += sec.w;
  });
  return [...by.values()];
}

// Steps 2 and 3 for one category: { id: facings } that take up to `room` cm. A product that is not in it stays off.
export function shrink(items, room, sold) {
  const slow = items.slice().sort((a, b) => sold(a.id) - sold(b.id) || b.w - a.w), f = Object.fromEntries(items.map(x => [x.id, x.f])), best = new Set(slow.slice(-Math.ceil(items.length / 3)).map(x => x.id));
  let used = sum(items, x => x.w * x.f);
  const less = x => { f[x.id]--; used -= x.w; };
  while (used > room) { const x = slow.filter(q => f[q.id] > 2).sort((a, b) => f[b.id] - f[a.id])[0]; if (!x) break; less(x); }
  for (const x of slow) if (used > room && f[x.id] > 1 && !best.has(x.id)) less(x);
  for (const x of slow.slice(0, -1)) if (used > room) { used -= x.w * f[x.id]; delete f[x.id]; }
  const last = slow[slow.length - 1];
  while (used > room && f[last.id] > 1) less(last);
  return f;
}

// from, to: sections ({ w, shelves }), `to` stays as it is. sold(id): what the other store sells of it. why(id): a reason to leave a product
// out before anything else, or ''. lies: things lie on the new shelves, so height is no limit.
// Returns { blocks: [section][shelf] = [{ id, f, s }], items, facings: { id: n }, off: [{ id, why }] }. why: 'slow', 'tall', or what why() said.
export function scalePlan(from, to, { sold, why = () => '', lies = false }) {
  const items = itemsOn(from), off = [], can = [];
  const slots = to.flatMap((s, d) => s.shelves.map((sh, r) => ({ d, r, n: s.shelves.length, w: wideOf(s, sh), h: lies ? Infinity : sh.h || 34 })));
  const fits = (x, q) => P[x.id].h <= q.h + .01 && x.w <= q.w + .01;
  items.forEach(x => { const no = why(x.id) || (slots.some(q => fits(x, q)) ? '' : 'tall'); if (no) off.push({ id: x.id, why: no }); else can.push(x); });
  const same = from.length === to.length && from.every((s, i) => Math.abs(s.w - to[i].w) < .1 && s.shelves.length === to[i].shelves.length);
  const cap = sum(slots, q => q.w), cats = Object.values(can.reduce((m, x) => { (m[catOf(x.id)] = m[catOf(x.id)] || []).push(x); return m; }, {}));

  // Step 4. The products in their order along the shelves, cut into as many stretches as there are sections.
  const place = facings => {
    const on = slots.map(() => ({ free: 0, l: [] })), list = can.filter(x => facings[x.id]).sort((a, b) => a.x - b.x || a.i - b.i), total = sum(list, x => x.w * facings[x.id]), left = [];
    on.forEach((o, k) => { o.free = slots[k].w; });
    const ends = to.map((s, d) => sum(slots.filter(q => q.d <= d), q => q.w) / cap * total);
    let at = 0;
    const want = new Map(can.map(x => [x.id, { d: 0, r: 0 }]));
    list.forEach(x => { const w = x.w * facings[x.id], d = same ? x.si : Math.max(0, ends.findIndex(e => at + w / 2 <= e + .01)), n = from[x.si].shelves.length; at += w; want.set(x.id, { d, r: n > 1 ? x.i / (n - 1) : 1 }); });
    const put = (x, f) => {
      const t = want.get(x.id), away = q => Math.abs(q.d - t.d) * 2 + Math.abs((q.n > 1 ? q.r / (q.n - 1) : 1) - t.r); // a shelf up or down before the section next to it
      const k = slots.map((q, i) => i).filter(i => fits(x, slots[i]) && x.w * f <= on[i].free + .01).sort((a, b) => away(slots[a]) - away(slots[b]))[0];
      if (k == null) return false;
      on[k].l.push({ ...x, f }); on[k].free -= x.w * f; return true;
    };
    list.slice().sort((a, b) => b.w * facings[b.id] - a.w * facings[a.id]).forEach(x => { if (!put(x, facings[x.id])) left.push(x); });
    return { on, left, put };
  };
  // Whole products leave a little room at the end of a shelf, so how much fits is only known by trying.
  let got;
  const wide = l => sum(l, x => x.w * x.f), whole = {};
  items.forEach(x => { const c = catOf(x.id); whole[c] = (whole[c] || 0) + x.w * x.f; });
  for (let full = 1; full > .5; full -= .02) {
    // each category its share of the room. One that needs less than that leaves the rest to the others
    const rooms = k => cats.map(l => Math.min(wide(l), k * whole[catOf(l[0].id)]));
    let k = Math.min(1, cap * full / (wide(items) || 1));
    while (k < 1 && sum(rooms(k + .01), v => v) <= cap * full) k += .01;
    got = place(Object.assign({}, ...rooms(k).map((v, i) => shrink(cats[i], v + .01, sold))));
    if (!got.left.length) break;
  }
  // The room that is left: products that stayed off, then facings that were taken off, best sellers first.
  const { on, put } = got, placed = () => new Set(on.flatMap(o => o.l.map(x => x.id))), first = (a, b) => sold(b.id) - sold(a.id), was = Object.fromEntries(can.map(x => [x.id, x.f]));
  const now = placed(); can.filter(x => !now.has(x.id)).sort(first).forEach(x => put(x, 1));
  on.forEach(o => { for (let x; (x = o.l.filter(q => q.f < was[q.id] && q.w <= o.free + .01).sort((a, b) => a.f - b.f || first(a, b))[0]);) { x.f++; o.free -= x.w; } });
  const done = placed(); can.forEach(x => { if (!done.has(x.id)) off.push({ id: x.id, why: 'slow' }); });
  // Two shelves that became one: each category, and in it each brand, side by side again.
  const order = l => {
    if (new Set(l.map(x => x.i)).size < 2) return l.sort((a, b) => a.x - b.x);
    const mid = key => { const m = {}; l.forEach(x => { (m[key(x)] = m[key(x)] || []).push(x.x); }); return x => sum(m[key(x)], v => v) / m[key(x)].length; };
    const cat = x => catOf(x.id), brand = x => `${cat(x)}|${P[x.id].brand}`, c = mid(cat), b = mid(brand);
    return l.sort((p, q) => c(p) - c(q) || cat(p).localeCompare(cat(q)) || b(p) - b(q) || brand(p).localeCompare(brand(q)) || p.x - q.x);
  };
  const blocks = to.map(s => s.shelves.map(() => [])), facings = {};
  on.forEach((o, k) => { const { d, r, h } = slots[k]; blocks[d][r] = order(o.l).map(x => { facings[x.id] = x.f; const s = Math.min(x.s, Math.max(1, Math.floor((h + .01) / P[x.id].h))); return s > 1 ? { id: x.id, f: x.f, s } : { id: x.id, f: x.f }; }); });
  return { blocks, items, facings, off };
}
