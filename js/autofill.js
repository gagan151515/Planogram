// Auto-fill for aisle planograms: put the products that aren't on the aisle yet onto the shelves,
// grouped by category then brand, and add facings until each shelf is about 95% full.
// The result is a starting point: everything stays editable, and Undo goes back in one step.
import { icon } from './icons.js';
import { P, PIDS, shelfUsed, salesRows, state } from './data.js';
import { SCOPES, keyOf, salesOf, tilesFor, planOf, unitsOf } from './share.js';
import { choices, fits, carried } from './goods.js';
import { esc, $, $$, dialog, toast } from './util.js';
import { stackFits } from './shelves.js';
import { trimRows, cutRows, idsOn, wideOf } from './flow.js';

const TARGET = .95;
export const kindOf = p => p.sub ? `${p.cat}|${p.sub}` : p.cat;

// More products than the shelves can hold: keep the ones this store sells most of, in the given order.
export function bestThatFit(ids, secs, store, facings = 2, share = .9) {
  const room = secs.reduce((t, s) => t + s.shelves.reduce((u, sh) => u + Math.max(0, wideOf(s, sh) * TARGET - shelfUsed(sh)), 0), 0) * share;
  const sold = id => (P[id].units ? P[id].units[store] || 0 : 0), keep = new Set();
  let used = 0;
  for (const id of ids.slice().sort((a, b) => sold(b) - sold(a))) { used += P[id].w * facings; if (used > room) break; keep.add(id); }
  return ids.filter(id => keep.has(id));
}
// Brand blocks leave some gaps, so how many products fit is only known by trying: fill copies of the shelves with
// fewer and fewer products, and keep the list that puts the most sales on them.
export function pickForShelves(ids, secs, store, fill, facings) {
  const value = l => l.reduce((t, id) => t + 1e-3 + (P[id].units ? P[id].units[store] || 0 : 0), 0);
  let best = ids, most = -1;
  for (const share of [.95, .85, .75, .65, .55, .45, .35]) {
    const list = bestThatFit(ids, secs, store, facings, share);
    const left = new Set(fill(secs.map(s => ({ w: s.w, shelves: s.shelves.map(sh => ({ ...sh, blocks: (sh.blocks || []).map(b => ({ ...b })) })) })), list).left);
    const got = value(list.filter(id => !left.has(id)));
    if (got > most) { most = got; best = list; }
    if (!left.size) break; // it all went on: fewer products can only be worse
  }
  return best;
}

const wide = id => P[id] ? P[id].w : 10;
export const single = id => !!P[id] && P[id].sub === 'Eggs'; // eggs always get one facing, stacked. More only by hand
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
  // 2) more facings, round by round, until each shelf is about 95% full
  const byShelf = new Map();
  added.forEach(([sh, sec, b]) => { if (!byShelf.has(sh)) byShelf.set(sh, { sec, bs: [] }); byShelf.get(sh).bs.push(b); });
  let extra = 0;
  byShelf.forEach(({ sec, bs }, sh) => {
    for (let grew = true; grew;) {
      grew = false;
      for (const b of bs) {
        if (b.f >= 8 || single(b.id)) continue;
        if (shelfUsed(sh) + P[b.id].w <= sec.w * TARGET) { b.f++; extra++; grew = true; }
      }
    }
  });
  return { placed: added.length, facings: added.length + extra, left: queue };
}


// Retail rules, the way grocery chains build a planogram when there is no sales data yet:
//  1. Group by category, then by brand (the shopper's decision order).
//  2. Each brand gets a VERTICAL block: a column running down several shelves, so every brand
//     gets some eye-level space and shoppers see the brand at a glance.
//  3. Inside a block, the tallest and heaviest items go at the bottom, the smallest at the top.
//  4. At least 2 facings per item (one facing sells out fast and looks gappy).
//  5. Then more facings, evenly, until each section is about 95% full.
// Sections that already have products are left as they are.
export function fillRetail(secs, ids, { clear = false } = {}) {
  if (clear) secs.forEach(sec => sec.shelves.forEach(sh => { sh.blocks = []; }));
  const minf = p => (single(p.id) ? 1 : 2);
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
  const colNeed = g => Math.max(Math.max(...g.items.map(p => p.w * minf(p))), g.items.reduce((t, p) => t + p.w * minf(p), 0) / nSh * 1.08);
  const share = free.length ? groups.reduce((t, g) => t + colNeed(g), 0) / free.length : 0;
  // split items into n shelf rows, bottom row first (items are tallest first, so tall ones go low)
  const chunk = (items, n) => { const rows = Array.from({ length: n }, () => []); const per = Math.ceil(items.length / n); items.forEach((p, i) => rows[n - 1 - Math.min(n - 1, Math.floor(i / per))].push(p)); return rows; };
  const rowW = row => row.reduce((t, p) => t + p.w * minf(p), 0);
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
    cols.push({ sec, w, segs: rows.map(row => row.map(p => ({ id: p.id, f: need > cap ? 1 : minf(p) }))) });
    usedW += w;
  }
  // 5) widen the columns evenly so each section ends up about 95% full, then add facings to match
  free.forEach(sec => {
    const cs = cols.filter(c => c.sec === sec); if (!cs.length) return;
    const k = sec.w * TARGET / cs.reduce((t, c) => t + c.w, 0);
    cs.forEach(c => { c.w *= Math.max(1, k); });
    cs.forEach(c => c.segs.forEach(seg => {
      if (!seg.length) return;
      for (let grew = true; grew;) {
        grew = false;
        for (const b of seg) {
          const used = seg.reduce((t, x) => t + P[x.id].w * x.f, 0);
          if (b.f < 24 && !single(b.id) && used + P[b.id].w <= c.w) { b.f++; grew = true; }
        }
      }
    }));
    sec.shelves.forEach((sh, r) => {
      sh.blocks = cs.flatMap(c => c.segs[r]);
      // a shelf with gaps (a small block above) shares the spare room among its products
      for (let grew = true; grew;) { grew = false; for (const b of sh.blocks) if (b.f < 24 && !single(b.id) && shelfUsed(sh) + P[b.id].w <= sec.w * TARGET) { b.f++; grew = true; } }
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
// without a place of the kind that is already in the section, half of the products of a fuller shelf in the section, other products without a
// place, half of any fuller shelf. Shelves that are not full yet get more facings, by sales.
// A shelf with only eggs has one facing of each: the room that is left gets other products too.
// Then what can be stacked is stacked. flat: shelves where things lie, not stacked.
// ids: products without a place. shelves: the ones to look at. Returns the facings added and the products placed.
export function fillBare(secs, ids, store, shelves, flat = new Set()) {
  const sold = id => (P[id].units ? P[id].units[store] || 0 : 0), count = () => secs.reduce((t, s) => t + s.shelves.reduce((u, sh) => u + sh.blocks.reduce((v, b) => v + b.f, 0), 0), 0), was = count();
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
      take(free.filter(id => kinds.has(kindOf(P[id])) && !(eggs && single(id)))) || (eggs ? take(free) || share(s.shelves) : share(s.shelves) || take(free)) || share(secs.flatMap(x => x.shelves));
    });
  });
  const high = (b, sh) => (flat.has(sh) ? 1 : stackOf(P[b.id], sh));
  secs.forEach(s => s.shelves.filter(sh => shelves.has(sh)).forEach(sh => {
    for (let b; (b = sh.blocks.filter(q => P[q.id] && !single(q.id) && shelfUsed(sh) + P[q.id].w <= wideOf(s, sh) * TARGET).sort((p, q) => sold(q.id) / q.f / high(q, sh) - sold(p.id) / p.f / high(p, sh))[0]);) b.f++;
    sh.blocks.forEach(b => { const n = high(b, sh); if (n > 1) b.s = n; else delete b.s; });
  }));
  return { facings: count() - was, placed };
}
// Facings by sales: every item gets one, the rest go to the item that sells the most units per facing it has. So an item that
// sells twice as much gets about twice the facings, and a slow one stays at 1 or 2. room: cm of shelf. Returns { id: facings }.
export function facingsBySales(ids, room, soldOf, most = () => 24) {
  const f = {}; let left = room;
  ids.forEach(id => { f[id] = 1; left -= P[id].w; });
  for (let times = 1; ;) { // first no item gets more than one full shelf. Is there room after that, they get another
    const can = ids.filter(id => !single(id) && P[id].w <= left), next = can.filter(id => f[id] < most(id) * times).sort((a, b) => soldOf(b) / f[b] - soldOf(a) / f[a])[0];
    if (next) { f[next]++; left -= P[next].w; } else if (can.length) times++; else return f;
  }
}
// Fill shelves that each have a category (js/share.js). slots: [{ s: section, sh: shelf, key, lies }], in order. taken: products that
// already have a place. Only empty shelves are filled, each with its own category: the best sellers that fit, every product in one spot.
// spread(key): on how many shelves the category goes in all, when these are only some of them. The others need products too.
const VARIETY = .6; // GUESS: at one facing each, the items take up to this much of the shelves. The rest is for more facings
// GUESS at what is alike: the name from the back, without the pack size. All sizes of one milk, then the other milks, then the creams.
const alike = p => p.name.replace(/\s*\([^()]*\)\s*$/, '').toLowerCase().split(/\s+/).filter(w => w !== 'jug').reverse().join(' ');
export function fillByPlan(slots, scope, store, taken, spread) {
  const by = new Map(), out = { placed: 0, facings: 0, left: [], bare: 0 };
  slots.forEach(x => { if (!x.sh.blocks.length && x.key) by.set(x.key, [...(by.get(x.key) || []), x]); });
  const sold = id => P[id].units[store], free = PIDS.filter(id => carried(P[id], store) && !taken.has(id) && fits(P[id], scope)).sort((a, b) => sold(b) - sold(a)), secs = [];
  by.forEach((mine, key) => {
    // in a freezer items lie flat, so their height doesn't count
    const shelves = mine.map(x => ({ src: x.s, w: wideOf(x.s, x.sh), h: x.lies ? 999 : x.sh.h || 34, blocks: [] })), room = shelves.reduce((t, s) => t + s.w, 0), widest = Math.max(...shelves.map(s => s.w)), low = { h: Math.min(...shelves.map(s => s.h)) };
    const ok = free.filter(id => keyOf(P[id].cat, P[id].sub, scope) === key && shelves.some(s => P[id].w <= s.w && stackFits(P[id], s, 1)));
    const most = Math.ceil(ok.length * Math.min(1, mine.length / (spread ? spread(key) || 1 : mine.length)));
    let used = 0;
    const list = ok.slice(0, most).filter((id, n) => (used += P[id].w * (single(id) ? VARIETY : 1)) <= room * VARIETY || n < mine.length);
    const f = facingsBySales(list, room, id => sold(id) / stackOf(P[id], low), id => Math.max(1, Math.floor(widest / P[id].w))), brand = id => P[id].brand || P[id].name, sales = {};
    list.forEach(id => { sales[brand(id)] = (sales[brand(id)] || 0) + sold(id); });
    // brand by brand, and what is alike side by side. Each shelf takes the next ones until their facings fill it.
    let queue = list.slice().sort((a, b) => sales[brand(b)] - sales[brand(a)] || brand(a).localeCompare(brand(b)) || alike(P[a]).localeCompare(alike(P[b])) || sold(b) - sold(a));
    let want = queue.reduce((t, id) => t + P[id].w * f[id], 0), space = room;
    shelves.forEach((s, i) => {
      const goal = single(queue[0]) ? Infinity : want * s.w / space, on = []; // eggs don't get wider: fill shelf after shelf
      let w = 0, min = 0;
      for (const id of queue) {
        const p = P[id], x = p.w * f[id];
        if (on.length && (w + x / 2 > goal || !single(id) && queue.length - on.length <= shelves.length - 1 - i)) break;
        if (stackFits(p, s, 1) && min + p.w <= s.w) { on.push(id); w += x; min += p.w; }
      }
      queue = queue.filter(id => !on.includes(id)); want -= w; space -= s.w;
      const g = facingsBySales(on, s.w, id => sold(id) / stackOf(P[id], s)); s.blocks = on.map(id => ({ id, f: g[id] }));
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
  fillBare(secs, free, store, new Set(secs.flatMap(s => s.shelves)));
  secs.forEach(s => s.mine.forEach((x, i) => { x.sh.blocks = s.shelves[i].blocks; }));
  const all = secs.flatMap(s => s.shelves.flatMap(sh => sh.blocks)), on = new Set(all.map(b => b.id)), keys = new Set(by.keys());
  out.placed = on.size; out.facings = all.reduce((t, b) => t + b.f, 0); out.bare = secs.reduce((t, s) => t + s.shelves.filter(sh => !sh.blocks.length).length, 0);
  out.left = free.filter(id => !on.has(id) && keys.has(keyOf(P[id].cat, P[id].sub, scope)));
  return out;
}

// The steps of an island are not all as wide: each one is filled as a section of its own. A view on the real shelves.
export const stepsOf = secs => secs.flatMap(s => s.shelves.some(sh => sh.w && sh.w !== s.w) ? s.shelves.map(sh => ({ w: wideOf(s, sh), shelves: [sh] })) : [s]);

export function autoFillDialog({ flow, holder, side, aisles = [holder], also = [], hist, onDone, label, defCats, scope, store }) {
  const secs = holder.sides[side];
  // products that already have a place in this store. also: ids on its other fixtures
  const others = aisles.filter(a => a !== holder);
  const unionOf = hs => { const set = new Set(also); hs.forEach(h => placedOn(h, flow).forEach(id => set.add(id))); return set; };
  const placed = unionOf([holder, ...others]), elsewhere = unionOf([{ sides: Object.fromEntries(Object.entries(holder.sides).filter(([s]) => s !== side)) }, ...others]); // when these shelves start over, what is on them can go on again
  const offered = PIDS.map(id => P[id]).filter(p => fits(p, scope)), listed = offered.some(p => p.units);
  const cats = choices(offered, scope).filter(c => c.key !== 'all');
  const C = Object.fromEntries(cats.map(c => [c.key, c]));
  let mine = listed && store != null; // only what this store carries
  const may = p => !mine || carried(p, store);
  const free = k => offered.filter(p => C[k].has(p) && may(p) && !(over ? elsewhere : placed).has(p.id));
  const onAisle = new Set([holder, ...others].flatMap(h => [...placedOn(h, flow)]).map(id => P[id] && P[id].cat).filter(Boolean));
  const first = k => (defCats ? defCats.includes(k) : onAisle.has(k)); // ticked to begin with
  const empty = secs.every(sec => sec.shelves.every(sh => !(sh.blocks || []).length));
  let over = empty;
  const st = state().stores[store], shared = listed && !!st && !!SCOPES[scope];
  const flat = new Set(st && SCOPES[scope] ? unitsOf(st, scope).flatMap(u => (u.lies ? u.secs.flatMap(s => s.shelves) : [])) : []); // where things lie
  dialog(`<h2>${icon('wand-sparkles')} Auto-fill ${esc(label || 'Side ' + side)}</h2>
    <div class="mut" style="margin:6px 0 16px;font-size:14px">Puts products that aren't on a shelf in this store yet onto the shelves, grouped by category and brand, then adds facings until each shelf is about 95% full. You can change anything afterwards, and Undo puts it back.</div>
    <div data-which><b style="font-size:14px">Which products?</b>
    <div class="af-cats">${cats.map(({ key: k, icon: ic, label: l }) => { const n = free(k).length; return `<label class="af-cat${n ? '' : ' off'}"><input type="checkbox" data-cat="${esc(k)}" ${n && first(k) ? 'checked' : ''} ${n ? '' : 'disabled'}>${ic ? icon(ic) : ''} ${esc(l)} <span class="tag">${n}</span></label>`; }).join('')}</div>
    ${mine ? `<label class="af-mine"><input type="checkbox" data-mine checked> Only products this store carries <span class="mut">· sold here in the last 2 months</span></label>` : ''}</div>
    <b style="font-size:14px">Layout</b>
    <div class="af-mode">
      <label><input type="radio" name="afs" value="retail" checked> <b>Retail rules</b> <span class="mut">· brand blocks down the shelves, tall items low, at least 2 facings, fills empty sections</span></label>
      <label><input type="radio" name="afs" value="simple"> Simple fill <span class="mut">· shelf by shelf, left to right</span></label>
      ${shared ? `<label><input type="radio" name="afs" value="sales"> Shelves by sales <span class="mut">· each category gets shelves by its share of this store's sales, only ${SCOPES[scope].toLowerCase()} items</span></label>
      <a class="af-plan" href="#/store/${esc(st.id)}/sales/${scope}/${esc(location.hash.split('/').slice(3).join('/'))}" data-plan>See or change the shelves</a>` : ''}
    </div>
    <b style="font-size:14px">Shelves</b>
    <div class="af-mode">
      <label><input type="radio" name="afm" value="keep" ${empty ? '' : 'checked'}> Keep what's there, fill the empty space</label>
      <label><input type="radio" name="afm" value="clear" ${empty ? 'checked' : ''}> Start ${label ? esc(label) : 'this side'} over</label>
    </div>
    <div class="foot"><span class="mut" style="font-size:13px" data-afsum></span><span class="row"><button class="pill flat" data-x>Cancel</button><button class="pill ac" data-ok>${icon('wand-sparkles')} Auto-fill</button></span></div>`, (d, close) => {
    const bySales = () => $('[name=afs]:checked', d).value === 'sales';
    const sum = () => {
      $('[data-which]', d).hidden = bySales();
      if (bySales()) { $('[data-afsum]', d).textContent = $('[name=afm]:checked', d).value === 'clear' ? 'Empties these shelves first' : 'Only the empty shelves are filled'; $('[data-ok]', d).disabled = false; return; }
      const ks = $$('[data-cat]:checked', d).map(x => x.dataset.cat);
      const n = ks.reduce((t, k) => t + free(k).length, 0);
      $('[data-afsum]', d).textContent = n ? `${n} products to place` : 'Tick at least one category';
      $('[data-ok]', d).disabled = !n;
    };
    $$('[data-cat]', d).forEach(x => x.addEventListener('change', sum)); sum();
    const recount = () => { $$('[data-cat]', d).forEach(x => { const n = free(x.dataset.cat).length; if (!n) x.checked = false; else if (x.disabled && first(x.dataset.cat)) x.checked = true; x.disabled = !n; x.parentNode.classList.toggle('off', !n); $('.tag', x.parentNode).textContent = n; }); sum(); };
    const mn = $('[data-mine]', d); if (mn) mn.addEventListener('change', () => { mine = mn.checked; recount(); });
    $$('[name=afs]', d).forEach(x => x.addEventListener('change', sum));
    $$('[name=afm]', d).forEach(x => x.addEventListener('change', () => { over = x.value === 'clear'; recount(); }));
    const pl = $('[data-plan]', d); if (pl) pl.addEventListener('click', close);
    $('[data-x]', d).addEventListener('click', close);
    $('[data-ok]', d).addEventListener('click', () => {
      if (bySales()) {
        const rows = salesOf(salesRows(), store, scope), plan = planOf(st, scope, rows);
        const here = secs.flatMap(s => s.shelves.map(sh => ({ s, sh }))), at = new Map(plan.slots.map((x, i) => [x.sh, plan.tiles[i]]));
        // shelves that don't take part in the store's plan are shared out on their own
        const own = here.every(x => at.has(x.sh)) ? null : tilesFor(rows, here.length);
        const slots = here.map((x, i) => ({ ...x, key: own ? own[i] : at.get(x.sh), lies: flat.has(x.sh) }));
        hist.push();
        const pool = over ? elsewhere : placed;
        if (over) secs.forEach(s => s.shelves.forEach(sh => { sh.blocks = []; }));
        const open = k => plan.slots.filter((x, i) => plan.tiles[i] === k && (!x.sh.blocks.length || here.some(h => h.sh === x.sh))).length;
        const r = fillByPlan(slots, scope, store, pool, own ? undefined : open);
        close(); onDone(r);
        toast(`Placed ${r.placed} products, ${r.facings} facings by sales${r.bare ? `. ${r.bare} shelves are empty: no products are left for them` : ''}. Undo to go back.`);
        return;
      }
      const ks = $$('[data-cat]:checked', d).map(x => x.dataset.cat);
      const clear = $('[name=afm]:checked', d).value === 'clear';
      const pool = clear ? elsewhere : placed;
      const all = ks.flatMap(k => offered.filter(p => C[k].has(p) && may(p) && !pool.has(p.id)).map(p => p.id)
        .sort((a, b) => (P[a].brand || '').localeCompare(P[b].brand || '') || P[a].name.localeCompare(P[b].name)));
      const list = stepsOf(secs), begun = !clear && list.length > secs.length && list.some(s => s.shelves[0].blocks.length); // brand blocks only go on empty steps: once one is begun, spread the products over all of them
      const fill = $('[name=afs]:checked', d).value === 'retail' && !begun ? fillRetail : fillSecs, order = pickForShelves(all, clear ? list.map(s => ({ w: s.w, shelves: s.shelves.map(sh => ({ ...sh, blocks: [] })) })) : list, store, fill, fill === fillRetail ? 2 : 1);
      let skipped = all.length - order.length;
      hist.push();
      const bare = new Set(secs.flatMap(sec => sec.shelves.filter(sh => clear || !sh.blocks.length)));
      const old = new Set(clear ? [] : secs.flatMap(sec => sec.shelves.flatMap(sh => sh.blocks)));
      const r = fill(list, order, { clear });
      if (listed && fill === fillRetail) { // brand blocks leave shelves empty here and there: the next best sellers go there
        const on = new Set(secs.flatMap(x => x.shelves.flatMap(sh => sh.blocks.map(b => b.id)))), rest = all.filter(id => !on.has(id));
        // first what belongs to the section, so what is alike stays together
        const kinds = s => new Set(s.shelves.flatMap(sh => sh.blocks.map(b => P[b.id] && kindOf(P[b.id]))));
        list.forEach(s => { const k = kinds(s), near = rest.filter(id => !on.has(id) && k.has(kindOf(P[id]))), gaps = fillSecs([s], bestThatFit(near, [s], store, 1, .7)); s.shelves.forEach(sh => sh.blocks.forEach(b => on.add(b.id))); r.placed += gaps.placed; r.facings += gaps.facings; });
        r.left = [];
        skipped = rest.filter(id => !on.has(id)).length;
      }
      const more = fillBare(list, all, store, bare, flat); r.facings += more.facings; r.placed += more.placed; skipped = Math.max(0, skipped - more.placed);
      if (flow) { // products already there may reach into the next section
        r.facings -= trimRows(secs, wide, b => !old.has(b));
        const cut = cutRows(secs, wide); r.facings -= cut.facings; r.placed -= cut.gone.length; r.left.push(...cut.gone);
      }
      const none = secs.reduce((t, x) => t + x.shelves.filter(sh => !sh.blocks.length).length, 0);
      close();
      onDone(r);
      toast(`Placed ${r.placed} products, ${r.facings} facings${r.left.length + skipped ? `. ${r.left.length + skipped} didn't fit` : ''}${none ? `. ${none} shelves are empty: no products are left for them` : ''}. Undo to go back.`);
    });
  });
}
