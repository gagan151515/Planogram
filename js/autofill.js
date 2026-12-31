// Auto-fill for aisle planograms: put the products that aren't on the aisle yet onto the shelves,
// best sellers of all stores first, grouped by category then brand, with 1 facing each, the top sellers 2.
// The result is a starting point: everything stays editable, and Undo goes back in one step.
import { icon } from './icons.js';
import { P, PIDS, shelfUsed, salesWhen, state, yearRows } from './data.js';
import { SCOPES, keyOf, salesOf, tilesFor, planOf, unitsOf, sectionsFor, drinksOf } from './share.js';
import { choices, fits, DRINK_CATS, kindOf as categoryOf } from './goods.js';
import { esc, $, $$, dialog, toast } from './util.js';
import { q } from './planhelp.js';
import { stackFits } from './shelves.js';
import { trimRows, cutRows, idsOn, wideOf } from './flow.js';

const TARGET = .95;
export const kindOf = p => p.sub ? `${p.cat}|${p.sub}` : p.cat;

// What an item sells in an average store (js/goods.js). The same for every store.
const sold = id => P[id].avg || 0;
export const single = id => !!P[id] && P[id].sub === 'Eggs'; // eggs always get one facing, stacked. More only by hand
// Facings: every product 1, and 2 for the top 10% of each category on these shelves (at least one), eggs never. More only by hand.
// ids: what stands on the shelves. Returns the Set of ids that get 2.
export function topOf(ids) {
  const by = new Map();
  new Set(ids).forEach(id => { if (P[id] && sold(id) > 0 && !single(id)) { const k = categoryOf(P[id]); by.set(k, [...(by.get(k) || []), id]); } });
  return new Set([...by.values()].flatMap(l => l.sort((a, b) => sold(b) - sold(a)).slice(0, Math.ceil(l.length / 10))));
}
const PLUS = 1.1; // the room the second facings take: one product in ten

// More products than the shelves can hold: keep the ones that sell most, in the given order.
export function bestThatFit(ids, secs, share = .9) {
  const room = secs.reduce((t, s) => t + s.shelves.reduce((u, sh) => u + Math.max(0, wideOf(s, sh) * TARGET - shelfUsed(sh)), 0), 0) * share, keep = new Set();
  let used = 0;
  for (const id of ids.slice().sort((a, b) => sold(b) - sold(a))) { used += P[id].w * PLUS; if (used > room) break; keep.add(id); }
  return ids.filter(id => keep.has(id));
}
// Brand blocks leave some gaps, so how many products fit is only known by trying: fill copies of the shelves with
// fewer and fewer products, and keep the list that puts the most sales on them.
export function pickForShelves(ids, secs, fill) {
  const value = l => l.reduce((t, id) => t + 1e-3 + sold(id), 0);
  let best = ids, top = -1;
  for (const share of [.95, .85, .75, .65, .55, .45, .35]) {
    const list = bestThatFit(ids, secs, share);
    const left = new Set(fill(secs.map(s => ({ w: s.w, shelves: s.shelves.map(sh => ({ ...sh, blocks: (sh.blocks || []).map(b => ({ ...b })) })) })), list).left);
    const got = value(list.filter(id => !left.has(id)));
    if (got > top) { top = got; best = list; }
    if (!left.size) break; // it all went on: fewer products can only be worse
  }
  return best;
}
// Room that is left on a shelf goes to the next best sellers of the kinds that are on its section, next to their own brand.
function topUp(secs, ids) {
  const on = new Set(secs.flatMap(s => s.shelves.flatMap(sh => sh.blocks.map(b => b.id)))), free = ids.filter(id => !on.has(id)).sort((a, b) => sold(b) - sold(a));
  secs.forEach(s => {
    const kinds = new Set(s.shelves.flatMap(sh => sh.blocks.map(b => P[b.id] && kindOf(P[b.id]))));
    s.shelves.forEach(sh => {
      for (let i; sh.blocks.length && (i = free.findIndex(id => kinds.has(kindOf(P[id])) && stackFits(P[id], sh, 1) && shelfUsed(sh) + P[id].w <= wideOf(s, sh) * TARGET)) >= 0;) {
        const [id] = free.splice(i, 1), at = sh.blocks.findLastIndex(b => P[b.id] && P[b.id].brand === P[id].brand);
        sh.blocks.splice(at < 0 ? sh.blocks.length : at + 1, 0, { id, f: 1 });
      }
    });
  });
}

// A best seller without its second facing: the weakest others on its shelf make way, if that is enough.
function seconds(secs, shelves, tops) {
  secs.forEach(s => s.shelves.filter(sh => shelves.has(sh)).forEach(sh => sh.blocks.filter(b => P[b.id] && b.f < 2 && tops.has(b.id)).sort((x, y) => sold(y.id) - sold(x.id)).forEach(b => {
    const out = []; let room = wideOf(s, sh) * TARGET - shelfUsed(sh);
    for (const x of sh.blocks.filter(q => P[q.id] && !tops.has(q.id)).sort((x, y) => sold(x.id) - sold(y.id))) { if (room >= P[b.id].w) break; out.push(x); room += P[x.id].w * x.f; }
    if (room >= P[b.id].w) { sh.blocks = sh.blocks.filter(x => !out.includes(x)); b.f++; }
  })));
}
// Puts topOf into effect: its products get 2 facings, all others on these shelves 1.
function topTwo(secs, shelves, unit = () => 0) {
  const reset = () => {
    const by = new Map(); secs.forEach(s => s.shelves.forEach(sh => by.set(unit(sh), [...(by.get(unit(sh)) || []), ...sh.blocks.map(b => b.id)])));
    const top = new Set([...by.values()].flatMap(l => [...topOf(l)]));
    secs.forEach(s => s.shelves.filter(sh => shelves.has(sh)).forEach(sh => sh.blocks.forEach(b => { if (!top.has(b.id)) b.f = 1; })));
    return top;
  };
  seconds(secs, shelves, reset()); reset(); // the ones that made way can leave one top seller too many
}
// A product makes way for a better seller of its own kind that has no place yet and fits there: brand blocks and tall items leave some out.
function upgrade(secs, ids, shelves) {
  const on = new Set(secs.flatMap(s => s.shelves.flatMap(sh => sh.blocks.map(b => b.id)))), free = ids.filter(id => !on.has(id));
  for (let again = true; again;) {
    again = false; free.sort((a, b) => sold(b) - sold(a));
    secs.flatMap(s => s.shelves.filter(sh => shelves.has(sh)).flatMap(sh => sh.blocks.filter(b => P[b.id]).map(b => ({ s, sh, b })))).sort((x, y) => sold(x.b.id) - sold(y.b.id)).forEach(({ s, sh, b }) => {
      const old = P[b.id], room = Math.max(wideOf(s, sh) * TARGET - shelfUsed(sh), 0) + old.w * b.f;
      const i = free.findIndex(id => sold(id) > sold(b.id) && kindOf(P[id]) === kindOf(old) && P[id].w <= room && stackFits(P[id], sh, 1)); if (i < 0) return;
      const [id] = free.splice(i, 1, b.id), at = sh.blocks.indexOf(b); sh.blocks.splice(at, 1);
      const pal = sh.blocks.findLastIndex(x => P[x.id] && P[x.id].brand === P[id].brand && kindOf(P[x.id]) === kindOf(old));
      sh.blocks.splice(pal < 0 ? at : pal + 1, 0, { id, f: 1 }); again = true;
    });
  }
}

const wide = id => P[id] ? P[id].w : 10;
// flow: the sections are one connected shelf. false: doors, each on its own. Not given: an endcap, everything on it counts.
const placedOn = (holder, flow) => new Set(Object.values(holder.sides).flatMap(ss => flow == null ? ss.flatMap(s => s.shelves.flatMap(sh => sh.blocks.map(b => b.id))) : (flow ? [ss] : ss.map(s => [s])).flatMap(l => idsOn(l, wide))));

// Fill `secs` (one side of an aisle) with `ids`. Returns { placed, facings, left }.
export function fillSecs(secs, ids, { clear = false } = {}) {
  if (clear) secs.forEach(sec => sec.shelves.forEach(sh => { sh.blocks = []; }));
  const queue = ids.slice();
  const added = [];   // [shelf, sec, block]
  // 1) one facing each, in order, shelf by shelf (top to bottom), section by section.
  //    Spread them over all the shelves: each shelf takes its share, so there is room left for facings.
  const shelves = secs.flatMap(sec => sec.shelves.map(sh => [sh, sec]));
  const roomOf = (sh, sec) => Math.max(0, sec.w * TARGET - shelfUsed(sh));
  const totalRoom = shelves.reduce((t, [sh, sec]) => t + roomOf(sh, sec), 0) || 1;
  const singles = queue.reduce((t, id) => t + (P[id] ? P[id].w : 0), 0);
  const share = Math.min(1, singles / totalRoom);
  const pass = full => shelves.forEach(([sh, sec]) => {
    let room = roomOf(sh, sec), budget = full ? room : room * share, used = 0;
    for (let i = 0; i < queue.length;) {
      const p = P[queue[i]];
      if (!p || !stackFits(p, sh, 1)) { i++; continue; }       // too tall here: try it on a later shelf
      if (p.w > room || (used && used + p.w > budget * 1.15)) break; // this shelf has its share: next shelf
      const b = { id: p.id, f: 1 };
      sh.blocks.push(b); added.push([sh, sec, b]); room -= p.w; used += p.w; queue.splice(i, 1);
    }
  });
  pass(false);
  if (queue.length) pass(true);
  return { placed: added.length, facings: added.reduce((t, [, , b]) => t + b.f, 0), left: queue };
}


// Retail rules, the way grocery chains build a planogram with the best sellers that fit:
//  1. Group by category, then by brand (the shopper's decision order).
//  2. Each brand gets a VERTICAL block: a column running down several shelves, so every brand
//     gets some eye-level space and shoppers see the brand at a glance.
//  3. Inside a block, the tallest and heaviest items go at the bottom, the smallest at the top.
//  4. 1 facing per item, top sellers 2.
// Sections that already have products are left as they are.
export function fillRetail(secs, ids, { clear = false } = {}) {
  if (clear) secs.forEach(sec => sec.shelves.forEach(sh => { sh.blocks = []; }));
  // brand groups, in the given order (category, then brand)
  const groups = [];
  ids.forEach(id => { const p = P[id]; if (!p) return; const g = groups[groups.length - 1]; if (g && g.brand === (p.brand || p.name) && g.cat === kindOf(p)) g.items.push(p); else groups.push({ brand: p.brand || p.name, cat: kindOf(p), items: [p] }); });
  const free = secs.filter(sec => sec.shelves.every(sh => !(sh.blocks || []).length));
  if (!free.length) return fillSecs(secs, ids);   // something on every section (always so on an endcap): fill the gaps instead
  // Small brands (fewer items than shelves) share a block with the next brand of the same category,
  // so every block reaches from the bottom shelf to the top one.
  const nSh = free.length ? free[0].shelves.length : 5;
  const blocks = [];
  groups.forEach(g => { const last = blocks[blocks.length - 1]; if (last && last.cat === g.cat && last.items.length < nSh) last.brands.push(g); else blocks.push({ cat: g.cat, brands: [g], get items() { return this.brands.flatMap(x => x.items); } }); });
  // inside a block: brands with the tallest items first (they end up lowest), tallest items first in each brand
  blocks.forEach(bk => { bk.brands.forEach(g => g.items.sort((a, b) => b.h - a.h || b.w - a.w)); bk.brands.sort((a, b) => b.items[0].h - a.items[0].h); });
  groups.length = 0; blocks.forEach(bk => groups.push({ brand: bk.brands.map(x => x.brand).join(' + '), cat: bk.cat, items: bk.items }));
  const left = [];
  let placed = 0, facings = 0;
  // 2) pack brand columns into the empty sections, left to right
  const cols = [];  // { sec, w, items }
  let si = 0, usedW = 0;
  const nOf = sec => sec.shelves.length;
  // spread the blocks over all the empty sections, not just the first ones
  const colNeed = g => Math.max(Math.max(...g.items.map(p => p.w)), g.items.reduce((t, p) => t + p.w, 0) / nSh * 1.08);
  const share = free.length ? groups.reduce((t, g) => t + colNeed(g), 0) / free.length : 0;
  // split items into n shelf rows, bottom row first (items are tallest first, so tall ones go low)
  const chunk = (items, n) => { const rows = Array.from({ length: n }, () => []); const per = Math.ceil(items.length / n); items.forEach((p, i) => rows[n - 1 - Math.min(n - 1, Math.floor(i / per))].push(p)); return rows; };
  const rowW = row => row.reduce((t, p) => t + p.w, 0);
  const queue = groups.map(g => g.items.filter(p => { const ok = free.length && free[0].shelves.some(sh => stackFits(p, sh, 1)); if (!ok) left.push(p); return ok; })).filter(x => x.length);
  while (queue.length) {
    const items = queue.shift();
    const sec = free[si]; if (!sec) { left.push(...items, ...queue.flat()); break; }
    const cap = sec.w * TARGET, n = nOf(sec);
    const rows = chunk(items, n), need = Math.max(...rows.map(rowW)), w = Math.min(need, cap);
    if (need > cap && items.length > 1) { const h = Math.ceil(items.length / 2); queue.unshift(items.slice(0, h), items.slice(h)); continue; }  // too big: two blocks
    if (usedW > 0 && (usedW + w > cap || (usedW + w / 2 > share && si < free.length - 1))) { si++; usedW = 0; queue.unshift(items); continue; }
    if (items[0].w > sec.w) { left.push(...items); continue; }
    // an item too tall for its row moves down to the first row it fits
    for (let r = 0; r < n; r++) rows[r] = rows[r].filter(p => { if (stackFits(p, sec.shelves[r], 1)) return true; for (let q = r + 1; q < n; q++) if (stackFits(p, sec.shelves[q], 1)) { rows[q].push(p); return false; } left.push(p); return false; });
    cols.push({ sec, w, segs: rows.map(row => row.map(p => ({ id: p.id, f: 1 }))) });
    usedW += w;
  }
  free.forEach(sec => {
    const cs = cols.filter(c => c.sec === sec); if (!cs.length) return;
    sec.shelves.forEach((sh, r) => {
      sh.blocks = cs.flatMap(c => c.segs[r]);
      sh.blocks.forEach(b => { placed++; facings += b.f; });
    });
  });
  return { placed, facings, left: left.map(p => p.id) };
}

// How many high Auto-fill stacks a product on this shelf: flat things like butter, eggs and small tubs, so they are seen with fewer
// facings. GUESS, all of it: what counts as flat, at most 4 high (eggs 3), and 4 cm left above for a hand. Lying in a freezer: not stacked.
const SOFT = /^(pouch|bottle|jug|carton)$/, BAGGED = /\b(shred|grated|bag|pouch|sticks?|strings?|slices?|sliced)/i;
// Yogurt tubs are stacked too, though they are taller than wide: 2 high. GUESS
const yogurt = p => /yogh?urt|skyr/i.test(p.name) && !/drink|kefir|choc|dressing/i.test(p.name) && /^(tub|cups|block)$/.test(p.kind || '') && p.h <= p.w * 1.45;
export function stackOf(p, sh) {
  const tall = p && p.h > p.w * .9;
  if (!p || (tall && !yogurt(p)) || SOFT.test(p.kind || '') || BAGGED.test(p.name) || (sh.h || 34) >= 999) return 1;
  return Math.max(1, Math.min(tall ? 2 : p.sub === 'Eggs' ? 3 : 4, Math.floor(((sh.h || 34) - 4) / p.h)));
}
// No product stands in two places, and no shelf stays empty while there are products for it. An empty shelf gets, in this order: products
// without a place of the kind that is already in the section, other products without a place, one kind at a time, half of the products of a
// fuller shelf in the section, half of any fuller shelf. Then more products go on (topUp) and the best get their second facing (topOf).
// A shelf with only eggs has one facing of each: the room that is left gets other products too.
// Then what can be stacked is stacked. flat: shelves where things lie, not stacked.
// ids: products without a place. shelves: the ones to look at. unit(shelf): the fixture it is in, each has its own top sellers. Returns the facings added and the products placed.
export function fillBare(secs, ids, shelves, flat = new Set(), unit = () => 0) {
  const count = () => secs.reduce((t, s) => t + s.shelves.reduce((u, sh) => u + sh.blocks.reduce((v, b) => v + b.f, 0), 0), 0), was = count();
  const used = new Set(secs.flatMap(s => s.shelves.flatMap(sh => sh.blocks.map(b => b.id)))), free = ids.filter(id => !used.has(id)).sort((a, b) => sold(b) - sold(a));
  let kinds = new Set(), placed = 0;
  secs.forEach(s => {
    const on = s.shelves.flatMap(sh => sh.blocks.map(b => P[b.id]).filter(Boolean).map(kindOf)); if (on.length) kinds = new Set(on);
    s.shelves.filter(sh => shelves.has(sh) && sh.blocks.every(b => single(b.id)) && shelfUsed(sh) < wideOf(s, sh) * .8).forEach(sh => {
      const eggs = sh.blocks.length, cap = wideOf(s, sh) * TARGET, room = () => cap - shelfUsed(sh), ok = id => P[id] && P[id].w <= room() && stackFits(P[id], sh, 1);
      const take = l => { const max = room(); let w = 0; const got = l.filter(ok).slice(0, 3).filter(id => (w += P[id].w) <= max); got.forEach(id => { sh.blocks.push({ id, f: 1 }); free.splice(free.indexOf(id), 1); placed++; }); return got.length; };
      const share = of => {
        const from = of.filter(x => x !== sh && shelves.has(x) && x.blocks.length > 1 && x.blocks.some(b => ok(b.id) && !single(b.id))).sort((a, b) => b.blocks.length - a.blocks.length)[0]; if (!from) return 0;
        const max = room(); let w = 0; const move = from.blocks.filter(b => ok(b.id) && !single(b.id)).slice(-Math.floor(from.blocks.length / 2)).filter(b => (w += P[b.id].w) <= max);
        from.blocks = from.blocks.filter(b => !move.includes(b)); sh.blocks.push(...move.map(b => ({ id: b.id, f: 1 }))); return move.length;
      };
      const next = free.find(ok); // the best seller that is left, with its own kind
      take(free.filter(id => kinds.has(kindOf(P[id])) && !(eggs && single(id)))) || take(free.filter(id => next && kindOf(P[id]) === kindOf(P[next]))) || take(free) || share(s.shelves) || share(secs.flatMap(x => x.shelves));
    });
  });
  const all = [...new Set([...ids, ...secs.flatMap(s => s.shelves.filter(sh => shelves.has(sh)).flatMap(sh => sh.blocks.map(b => b.id)))])].filter(id => P[id]), blocks = () => secs.reduce((t, s) => t + s.shelves.reduce((u, sh) => u + sh.blocks.length, 0), 0), had = blocks();
  for (let i = 0; i < 3; i++) {
    topUp(secs, all); upgrade(secs, all, shelves);
    topTwo(secs, shelves, unit);
  }
  placed += blocks() - had;
  const high = (b, sh) => (flat.has(sh) ? 1 : stackOf(P[b.id], sh));
  secs.forEach(s => s.shelves.filter(sh => shelves.has(sh)).forEach(sh => {
    sh.blocks.forEach(b => { const n = high(b, sh); if (n > 1) b.s = n; else delete b.s; });
  }));
  return { facings: count() - was, placed };
}
// With so few facings a category can run out of products: then it gets no more shelves than it can fill, and the others get them.
// GUESS: shelves of 4 ft.
export function capped(cats, scope) {
  const wide = {};
  PIDS.forEach(id => { if (sold(id) > 0) { const k = keyOf(P[id].cat, P[id].sub, scope); wide[k] = (wide[k] || 0) + P[id].w * PLUS; } });
  return cats.map(c => ({ ...c, max: Math.max(1, Math.min(c.max || Infinity, Math.floor((wide[c.key] || 0) / (121.92 * TARGET)))) }));
}
// Fill shelves that each have a category (js/share.js). slots: [{ s: section, sh: shelf, key, lies, unit }], in order. taken: products that
// already have a place. Only empty shelves are filled, each with its own category: the best sellers that fit, every product in one spot.
// drinks: keys of drinks from the dry aisles that go along (DRINK_CATS).
// spread(key): on how many shelves the category goes in all, when these are only some of them. The others need products too.
// GUESS at what is alike: the name from the back, without the pack size. All sizes of one milk, then the other milks, then the creams.
const alike = p => p.name.replace(/\s*\([^()]*\)\s*$/, '').toLowerCase().split(/\s+/).filter(w => w !== 'jug').reverse().join(' ');
export function fillByPlan(slots, scope, taken, spread, drinks = []) {
  const by = new Map(), out = { placed: 0, facings: 0, left: [], bare: 0 };
  slots.forEach(x => { if (!x.sh.blocks.length && x.key) by.set(x.key, [...(by.get(x.key) || []), x]); });
  const key = id => keyOf(P[id].cat, P[id].sub, scope), free = PIDS.filter(id => sold(id) > 0 && !taken.has(id) && (fits(P[id], scope) || drinks.includes(key(id)))).sort((a, b) => sold(b) - sold(a)), secs = [];
  by.forEach((mine, k) => {
    // in a freezer items lie flat, so their height doesn't count
    const shelves = mine.map(x => ({ src: x.s, w: wideOf(x.s, x.sh), h: x.lies ? 999 : x.sh.h || 34, blocks: [] })), room = shelves.reduce((t, s) => t + s.w, 0), widest = Math.max(...shelves.map(s => s.w));
    const ok = free.filter(id => key(id) === k && shelves.some(s => P[id].w <= s.w && stackFits(P[id], s, 1)));
    const part = Math.ceil(ok.length * Math.min(1, mine.length / (spread ? spread(k) || 1 : mine.length)));
    let used = 0;
    const list = ok.slice(0, part).filter((id, n) => (used += P[id].w * PLUS) <= room * TARGET || n < mine.length);
    const brand = id => P[id].brand || P[id].name, sales = {};
    list.forEach(id => { sales[brand(id)] = (sales[brand(id)] || 0) + sold(id); });
    // brand by brand, and what is alike side by side. Shelf after shelf is filled. Shelves that are left get other products (fillBare).
    let queue = list.slice().sort((a, b) => sales[brand(b)] - sales[brand(a)] || brand(a).localeCompare(brand(b)) || alike(P[a]).localeCompare(alike(P[b])) || sold(b) - sold(a));
    shelves.forEach(s => {
      const on = [];
      let w = 0, min = 0;
      for (const id of queue) {
        const p = P[id], x = p.w * PLUS;
        if (on.length && w + x / 2 > s.w * TARGET) break;
        if (stackFits(p, s, 1) && min + p.w <= s.w) { on.push(id); w += x; min += p.w; }
      }
      queue = queue.filter(id => !on.includes(id));
      s.blocks = on.map(id => ({ id, f: 1 }));
    });
    // in one section the tallest items go lowest
    shelves.forEach((s, i) => {
      if (i && shelves[i - 1].src === s.src) return;
      const at = shelves.flatMap((o, k) => (o.src === s.src ? [k] : [])), tall = r => Math.max(0, ...r.map(b => P[b.id].h)), rows = at.map(k => shelves[k].blocks).sort((a, b) => tall(a) - tall(b));
      if (at.every((k, n) => shelves[k].w === s.w && tall(rows[n]) <= shelves[k].h)) at.forEach((k, n) => { shelves[k].blocks = rows[n]; });
    });
    secs.push({ w: widest, shelves, mine });
  });
  // a category with fewer products than shelves: other products of this part of the store go there
  const unit = new Map(secs.flatMap(s => s.shelves.map((sh, i) => [sh, s.mine[i].unit])));
  fillBare(secs, free, new Set(secs.flatMap(s => s.shelves)), undefined, sh => unit.get(sh));
  secs.forEach(s => s.mine.forEach((x, i) => { x.sh.blocks = s.shelves[i].blocks; }));
  const all = secs.flatMap(s => s.shelves.flatMap(sh => sh.blocks)), on = new Set(all.map(b => b.id)), keys = new Set(by.keys());
  out.placed = on.size; out.facings = all.reduce((t, b) => t + b.f, 0); out.bare = secs.reduce((t, s) => t + s.shelves.filter(sh => !sh.blocks.length).length, 0);
  out.left = free.filter(id => !on.has(id) && keys.has(key(id)));
  return out;
}

// The steps of an island are not all as wide: each one is filled as a section of its own. A view on the real shelves.
export const stepsOf = secs => secs.flatMap(s => s.shelves.some(sh => sh.w && sh.w !== s.w) ? s.shelves.map(sh => ({ w: wideOf(s, sh), shelves: [sh] })) : [s]);

// Connected shelves: products of one section run on into the next, but not when that one has another category (is(id)).
// Then its first product is held at the section's own left edge (placeRow in js/flow.js).
export function keepApart(secs, is) {
  secs.forEach((s, i) => i && s.shelves.forEach((sh, j) => {
    const before = secs[i - 1].shelves[j], a = before && before.blocks.at(-1), b = sh.blocks[0];
    if (a && b && is(a.id) !== is(b.id)) b.at = 0;
  }));
}

// How Auto-fill decides, in plain words: behind the question marks.
const helpText = () => `<ul>
  <li><b>Which items:</b> everything any of our stores sold (${esc(salesWhen())}) that belongs on these shelves and has no place in this store yet. An item this store doesn't carry can come up too.</li>
  <li><b>Which go first:</b> top sellers of all stores, not of this store or of a brand. For each item: the average sales $ of the stores that sell it.</li>
  <li><b>If not everything fits:</b> the lowest sellers stay off.</li>
  <li><b>Where:</b> every section gets one category and keeps it. The more a category sells, the more sections it gets, side by side. Small categories share a section. In a section it goes by brand, tall items low. Every item has one spot.</li>
  <li><b>Facings:</b> every item gets 1. Of each category on these shelves, only the top 10% gets 2, by the same average sales. Eggs always get 1. Add more by hand.</li>
  <li><b>Drinks:</b> pop, juice and water only go in a cooler when you tick them. On a cooler endcap they are ticked already.</li>
  <li><b>Shelves by sales:</b> how many shelves a category gets follows this store's own sales $ of 12 months, but never more than it has items for. See the percentages, give a category more or fewer shelves and move the blocks under "See or change the shelves". The items on them are picked as above.</li></ul>`;
export const autoFillHelp = () => dialog(`<h2>How does Auto-fill decide?</h2><div class="af-help">${helpText()}</div><div class="foot"><span></span><button class="pill ac" data-x>OK</button></div>`, (d, close) => $('[data-x]', d).addEventListener('click', close));

export function autoFillDialog({ flow, holder, side, aisles = [holder], also = [], hist, onDone, label, defCats, scope, store }) {
  const secs = holder.sides[side];
  // products that already have a place in this store. also: ids on its other fixtures
  const others = aisles.filter(a => a !== holder);
  const unionOf = hs => { const set = new Set(also); hs.forEach(h => placedOn(h, flow).forEach(id => set.add(id))); return set; };
  const placed = unionOf([holder, ...others]), elsewhere = unionOf([{ sides: Object.fromEntries(Object.entries(holder.sides).filter(([s]) => s !== side)) }, ...others]); // when these shelves start over, what is on them can go on again
  const part = scope === 'drinks' ? 'cooler' : scope, wet = /^(cooler|cold|drinks)$/.test(scope); // wet: drinks from the dry aisles can go along
  const offered = PIDS.map(id => P[id]).filter(p => fits(p, scope) || wet && fits(p, 'drinks')), listed = offered.some(p => p.avg);
  const cats = choices(offered, part).filter(c => c.key !== 'all');
  const C = Object.fromEntries([...cats, ...DRINK_CATS].map(c => [c.key, c]));
  const may = p => !listed || p.avg > 0; // sold in any of the stores
  const free = k => offered.filter(p => C[k].has(p) && may(p) && !(over ? elsewhere : placed).has(p.id));
  const onAisle = new Set([holder, ...others].flatMap(h => [...placedOn(h, flow)]).map(id => P[id] && P[id].cat).filter(Boolean));
  const st = state().stores[store], kept = st ? drinksOf(st, part) : []; // dry drinks picked for this cooler on Shelves by sales
  const first = k => kept.includes(k) || (defCats ? defCats.includes(k) : onAisle.has(k)); // ticked to begin with
  const empty = secs.every(sec => sec.shelves.every(sh => !(sh.blocks || []).length));
  let over = empty;
  const shared = listed && !!st && !!SCOPES[part];
  const flat = new Set(st && SCOPES[part] ? unitsOf(st, part).flatMap(u => (u.lies ? u.secs.flatMap(s => s.shelves) : [])) : []); // where things lie
  const chip = ({ key: k, icon: ic, label: l }) => { const n = free(k).length; return `<label class="af-cat${n ? '' : ' off'}"><input type="checkbox" data-cat="${esc(k)}" ${n && first(k) ? 'checked' : ''} ${n ? '' : 'disabled'}>${ic ? icon(ic) : ''} ${esc(l)} <span class="tag">${n}</span></label>`; };
  dialog(`<h2>${icon('wand-sparkles')} Auto-fill ${esc(label || 'Side ' + side)}</h2>
    <div class="mut" style="margin:6px 0 12px;font-size:14px">Puts the best sellers of all stores that aren't on a shelf in this store yet onto the shelves, by category and brand. You can change anything afterwards, and Undo puts it back.</div>
    <details class="af-help"><summary>${icon('circle-help')} How does it decide?</summary>${helpText()}</details>
    <div data-which><b style="font-size:14px">Which products?</b> ${q('pl-which')}
    <div class="af-cats">${cats.map(chip).join('')}</div></div>
    ${wet ? `<div class="af-row"><label class="af-mine"><input type="checkbox" data-drinks ${DRINK_CATS.some(c => first(c.key)) ? 'checked' : ''}> Add drinks that don't need a cooler <span class="mut">· pop, juice, water</span></label>${q('pl-drinks')}</div>
    <div class="af-cats" data-wet>${DRINK_CATS.map(chip).join('')}</div>` : ''}
    <b style="font-size:14px">Layout</b> ${q('pl-layout')}
    <div class="af-mode">
      <label><input type="radio" name="afs" value="retail" checked> <b>Retail rules</b> <span class="mut">· brand blocks down the shelves, tall items low, fills empty sections</span></label>
      <label><input type="radio" name="afs" value="simple"> Simple fill <span class="mut">· shelf by shelf, left to right</span></label>
      ${shared ? `<label><input type="radio" name="afs" value="sales"> Shelves by sales <span class="mut">· each category gets shelves by its share of this store's sales, only ${SCOPES[part].toLowerCase()} items</span></label>` : ''}
    </div>
    ${shared ? `<div><a class="pill soft af-plan" href="#/store/${esc(st.id)}/sales/${part}/${esc(location.hash.split('/').slice(3).join('/'))}" data-plan>See or change the shelves</a> ${q('pl-two')} <span class="mut" style="font-size:14px">Percentages, plus and minus, blocks to move</span></div>` : ''}
    <b style="font-size:14px">Shelves</b> ${q('pl-keep')}
    <div class="af-mode">
      <label><input type="radio" name="afm" value="keep" ${empty ? '' : 'checked'}> Keep what's there, fill the empty space</label>
      <label><input type="radio" name="afm" value="clear" ${empty ? 'checked' : ''}> Start ${label ? esc(label) : 'this side'} over</label>
    </div>
    <div class="foot"><span class="mut" style="font-size:13px" data-afsum></span><span class="row"><button class="pill flat" data-x>Cancel</button><button class="pill ac" data-ok>${icon('wand-sparkles')} Auto-fill</button></span></div>`, (d, close) => {
    const bySales = () => $('[name=afs]:checked', d).value === 'sales';
    // one category to a section. Not on an endcap or an island: that is one section with everything
    const ticked = () => $$('[data-cat]:checked', d).map(x => x.dataset.cat), apart = flow != null && secs.length > 1;
    let sets = [], split = []; // the categories to share out, and what each section gets: keys, or null = more of what is on it
    const setOf = id => (sets.find(c => c.has(P[id])) || { key: kindOf(P[id]) }).key;
    const share = () => {
      const ks = ticked(), subs = ks.length === 1 ? choices(offered, part, ks[0]).filter(c => c.sub) : []; // one main category: by its subcategories
      sets = subs.length ? subs : ks.map(k => C[k]);
      const taken = over ? elsewhere : placed, room = secs.reduce((t, s) => t + s.shelves.reduce((u, sh) => u + wideOf(s, sh), 0), 0) / secs.length * TARGET;
      const list = sets.map(c => { const l = offered.filter(p => c.has(p) && may(p) && !taken.has(p.id)); return { key: c.key, cat: (l[0] || {}).cat, sales: l.reduce((t, p) => t + (p.avg || .001), 0), max: Math.max(1, Math.floor(l.reduce((t, p) => t + p.w * PLUS, 0) / room + .25)) }; }).filter(c => c.sales);
      const open = secs.map(s => over || s.shelves.every(sh => !sh.blocks.length)), plan = list.length ? sectionsFor(list, open.filter(Boolean).length) : [];
      split = open.map(o => (o ? plan.shift() || [] : null));
    };
    const sum = () => {
      $('[data-which]', d).hidden = bySales();
      if (bySales()) { $('[data-afsum]', d).textContent = $('[name=afm]:checked', d).value === 'clear' ? 'Empties these shelves first' : 'Only the empty shelves are filled'; $('[data-ok]', d).disabled = false; return; }
      const ks = ticked();
      const n = ks.reduce((t, k) => t + free(k).length, 0);
      $('[data-afsum]', d).textContent = n ? `${n} products to place` : 'Tick at least one category';
      $('[data-ok]', d).disabled = !n;
    };
    $$('[data-cat]', d).forEach(x => x.addEventListener('change', sum)); sum();
    const recount = () => { $$('[data-cat]', d).forEach(x => { const n = free(x.dataset.cat).length; if (!n) x.checked = false; else if (x.disabled && first(x.dataset.cat)) x.checked = true; x.disabled = !n; x.parentNode.classList.toggle('off', !n); $('.tag', x.parentNode).textContent = n; }); sum(); };
    const dr = $('[data-drinks]', d), wetRow = $('[data-wet]', d), drinks = () => (wetRow ? $$('[data-cat]:checked', wetRow).map(x => x.dataset.cat) : []);
    if (dr) { wetRow.hidden = !dr.checked; dr.addEventListener('change', () => { wetRow.hidden = !dr.checked; $$('[data-cat]', wetRow).forEach(x => { x.checked = dr.checked && !x.disabled; }); sum(); }); }
    $$('[name=afs]', d).forEach(x => x.addEventListener('change', sum));
    $$('[name=afm]', d).forEach(x => x.addEventListener('change', () => { over = x.value === 'clear'; recount(); }));
    const pl = $('[data-plan]', d); if (pl) pl.addEventListener('click', close);
    $('[data-x]', d).addEventListener('click', close);
    $('[data-ok]', d).addEventListener('click', () => {
      if (bySales()) {
        const more = drinks(), rows = capped(salesOf(yearRows(), store, part, more), part), plan = planOf(st, part, rows);
        const here = secs.flatMap(s => s.shelves.map(sh => ({ s, sh }))), at = new Map(plan.slots.map((x, i) => [x.sh, plan.tiles[i]]));
        // shelves that don't take part in the store's plan are shared out on their own, and so are shelves with other drinks than the plan has
        const own = more.slice().sort().join() === kept.slice().sort().join() && here.every(x => at.has(x.sh)) ? null : tilesFor(rows, here.length);
        const slots = here.map((x, i) => ({ ...x, key: own ? own[i] : at.get(x.sh), lies: flat.has(x.sh) }));
        hist.push();
        const pool = over ? elsewhere : placed;
        if (over) secs.forEach(s => s.shelves.forEach(sh => { sh.blocks = []; }));
        const open = k => plan.slots.filter((x, i) => plan.tiles[i] === k && (!x.sh.blocks.length || here.some(h => h.sh === x.sh))).length;
        const r = fillByPlan(slots, part, pool, own ? undefined : open, more);
        if (flow) keepApart(secs, id => keyOf(P[id].cat, P[id].sub, part));
        close(); onDone(r);
        toast(`Placed ${r.placed} products, ${r.facings} facings${r.bare ? `. ${r.bare} shelves are empty: no products are left for them` : ''}. Undo to go back.`);
        return;
      }
      const ks = ticked();
      const clear = $('[name=afm]:checked', d).value === 'clear';
      const pool = clear ? elsewhere : placed;
      const all = ks.flatMap(k => offered.filter(p => C[k].has(p) && may(p) && !pool.has(p.id)).map(p => p.id)
        .sort((a, b) => (P[a].brand || '').localeCompare(P[b].brand || '') || P[a].name.localeCompare(P[b].name)));
      if (apart) share();
      hist.push();
      const old = new Set(clear ? [] : secs.flatMap(sec => sec.shelves.flatMap(sh => sh.blocks)));
      if (clear) secs.forEach(sec => sec.shelves.forEach(sh => { sh.blocks = []; }));
      const bare = new Set(secs.flatMap(sec => sec.shelves.filter(sh => !sh.blocks.length))), r = { placed: 0, facings: 0 };
      const go = (list, ids) => {
        const begun = list.length > secs.length && list.some(s => s.shelves[0].blocks.length); // brand blocks only go on empty steps: once one is begun, spread the products over all of them
        const fill = $('[name=afs]:checked', d).value === 'retail' && !begun ? fillRetail : fillSecs;
        for (const x of [fill(list, pickForShelves(ids, list, fill)), fillBare(list, ids, bare, flat)]) { r.placed += x.placed; r.facings += x.facings; }
      };
      if (!apart) go(stepsOf(secs), all);
      else { // the sections of one category are filled together. First the ones that get more of what is on them
        const by = new Map();
        split.forEach((keys, i) => { const k = keys ? keys.join() : i; by.set(k, [...(by.get(k) || []), i]); });
        [...by.values()].sort((x, y) => !!split[x[0]] - !!split[y[0]]).forEach(at => {
          const list = at.map(i => secs[i]), used = new Set(secs.flatMap(s => s.shelves.flatMap(sh => sh.blocks.map(b => b.id))));
          const keys = split[at[0]] || [...new Set(list.flatMap(s => s.shelves.flatMap(sh => sh.blocks.filter(b => P[b.id]).map(b => setOf(b.id)))))];
          go(list, all.filter(id => !used.has(id) && keys.includes(setOf(id))));
          // small categories that share a section: each in one piece on every shelf
          if (keys.length > 1) list.forEach(s => s.shelves.forEach(sh => { if (bare.has(sh)) sh.blocks.sort((a, b) => keys.indexOf(setOf(a.id)) - keys.indexOf(setOf(b.id))); }));
        });
        // the groups above each had their own top sellers, the rule is for these shelves together
        const tally = () => { const l = secs.flatMap(s => s.shelves.flatMap(sh => sh.blocks)); return [l.length, l.reduce((t, b) => t + b.f, 0)]; }, was = tally();
        topTwo(secs, bare); upgrade(secs, all, bare); topTwo(secs, bare); const now = tally(); r.placed += now[0] - was[0]; r.facings += now[1] - was[1];
        if (flow) keepApart(secs, setOf);
      }
      if (flow) { // products already there may reach into the next section
        r.facings -= trimRows(secs, wide, b => !old.has(b));
        const cut = cutRows(secs, wide); r.facings -= cut.facings; r.placed -= cut.gone.length;
      }
      const none = secs.reduce((t, x) => t + x.shelves.filter(sh => !sh.blocks.length).length, 0);
      const on = new Set(secs.flatMap(x => x.shelves.flatMap(sh => sh.blocks.map(b => b.id)))), out = all.filter(id => !on.has(id)).length;
      close();
      onDone(r);
      toast(`Placed ${r.placed} products, ${r.facings} facings${out ? `. ${out} didn't fit` : ''}${none ? `. ${none} shelves are empty: no products are left for them` : ''}. Undo to go back.`);
    });
  });
}
