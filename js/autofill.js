// Auto-fill for aisle planograms: put the products that aren't on the aisle yet onto the shelves,
// grouped by category then brand, and add facings until each shelf is about 95% full.
// The result is a starting point: everything stays editable, and Undo goes back in one step.
import { icon } from './icons.js';
import { P, PIDS, shelfUsed, salesRows, state } from './data.js';
import { SCOPES, keyOf, salesOf, tilesFor, planOf } from './share.js';
import { choices, fits, carried } from './goods.js';
import { esc, $, $$, dialog, toast } from './util.js';
import { stackFits } from './shelves.js';
import { trimRows, cutRows, idsOn, wideOf } from './flow.js';

const TARGET = .95;
const kindOf = p => p.sub ? `${p.cat}|${p.sub}` : p.cat;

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
        if (b.f >= 8) continue;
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
  const MINF = 2;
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
  const colNeed = g => Math.max(Math.max(...g.items.map(p => p.w * MINF)), g.items.reduce((t, p) => t + p.w * MINF, 0) / nSh * 1.08);
  const share = free.length ? groups.reduce((t, g) => t + colNeed(g), 0) / free.length : 0;
  // split items into n shelf rows, bottom row first (items are tallest first, so tall ones go low)
  const chunk = (items, n) => { const rows = Array.from({ length: n }, () => []); const per = Math.ceil(items.length / n); items.forEach((p, i) => rows[n - 1 - Math.min(n - 1, Math.floor(i / per))].push(p)); return rows; };
  const rowW = row => row.reduce((t, p) => t + p.w * MINF, 0);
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
    cols.push({ sec, w, segs: rows.map(row => row.map(p => ({ id: p.id, f: need > cap ? 1 : MINF }))) });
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
          if (b.f < 24 && used + P[b.id].w <= c.w) { b.f++; grew = true; }
        }
      }
    }));
    sec.shelves.forEach((sh, r) => {
      sh.blocks = cs.flatMap(c => c.segs[r]);
      // a shelf with gaps (a small block above) shares the spare room among its products
      for (let grew = true; grew;) { grew = false; for (const b of sh.blocks) if (b.f < 24 && shelfUsed(sh) + P[b.id].w <= sec.w * TARGET) { b.f++; grew = true; } }
      sh.blocks.forEach(b => { placed++; facings += b.f; });
    });
  });
  return { placed, facings, left: left.map(p => p.id) };
}

// No shelf stays empty when the products run out: the best sellers of `ids` get a second spot there, first those of the kind that
// is already in the section. Shelves that are not full yet get more facings, by sales. shelves: the ones to look at. Returns the facings added.
export function fillBare(secs, ids, store, shelves) {
  const sold = id => (P[id].units ? P[id].units[store] || 0 : 0), have = {};
  secs.forEach(s => s.shelves.forEach(sh => sh.blocks.forEach(b => { have[b.id] = (have[b.id] || 0) + b.f; })));
  const need = (a, b) => sold(b) / (have[b] || 1) - sold(a) / (have[a] || 1);
  let kinds = new Set(), n = 0;
  secs.forEach(s => {
    const on = s.shelves.flatMap(sh => sh.blocks.map(b => P[b.id]).filter(Boolean).map(kindOf)); if (on.length) kinds = new Set(on);
    s.shelves.filter(sh => shelves.has(sh)).forEach(sh => {
      const cap = wideOf(s, sh) * TARGET, add = b => { b.f++; have[b.id] = (have[b.id] || 0) + 1; n++; };
      if (!sh.blocks.length) {
        const fit = ids.filter(id => P[id].w <= cap && stackFits(P[id], sh, 1)), near = fit.filter(id => kinds.has(kindOf(P[id])));
        for (const id of (near.length ? near : fit).sort(need).slice(0, 3)) if (shelfUsed(sh) + P[id].w <= cap) { const b = { id, f: 0 }; sh.blocks.push(b); add(b); }
      }
      for (let b; (b = sh.blocks.filter(q => P[q.id] && shelfUsed(sh) + P[q.id].w <= cap).sort((p, q) => need(p.id, q.id))[0]);) add(b);
    });
  });
  return n;
}
// Facings by sales: every item gets one, the rest go to the item that sells the most units per facing it has. So an item that
// sells twice as much gets about twice the facings, and a slow one stays at 1 or 2. room: cm of shelf. Returns { id: facings }.
export function facingsBySales(ids, room, soldOf, most = () => 24) {
  const f = {}; let left = room;
  ids.forEach(id => { f[id] = 1; left -= P[id].w; });
  for (let times = 1; ;) { // first no item gets more than one full shelf. Is there room after that, they get another
    const can = ids.filter(id => P[id].w <= left), next = can.filter(id => f[id] < most(id) * times).sort((a, b) => soldOf(b) / f[b] - soldOf(a) / f[a])[0];
    if (next) { f[next]++; left -= P[next].w; } else if (can.length) times++; else return f;
  }
}
// Fill shelves that each have a category (js/share.js). slots: [{ s: section, sh: shelf, key, lies }], in order. taken: products that
// already have a place. Only empty shelves are filled, each with its own category: the best sellers that fit, brand by brand.
const VARIETY = .6; // GUESS: at one facing each, the items take up to this much of the shelves. The rest is for more facings
export function fillByPlan(slots, scope, store, taken) {
  const by = new Map(), out = { placed: 0, facings: 0, left: [], bare: 0 };
  slots.forEach(x => { if (!x.sh.blocks.length && x.key) by.set(x.key, [...(by.get(x.key) || []), x]); });
  by.forEach((mine, key) => {
    const sold = id => P[id].units[store], every = PIDS.filter(id => carried(P[id], store) && keyOf(P[id].cat, P[id].sub, scope) === key).sort((a, b) => sold(b) - sold(a)), ids = every.filter(id => !taken.has(id));
    // in a freezer items lie flat, so their height doesn't count
    const shelves = mine.map(x => ({ src: x.s, w: wideOf(x.s, x.sh), h: x.lies ? 999 : x.sh.h || 34 })), room = shelves.reduce((t, s) => t + s.w, 0), widest = Math.max(...shelves.map(s => s.w));
    const fit = l => l.filter(id => shelves.some(s => P[id].w <= s.w && stackFits(P[id], s, 1))), fresh = fit(ids);
    const ok = fresh.length < mine.length ? fit(every) : fresh; // too few without a place: the best sellers get a second spot
    const pack = share => {
      let used = 0;
      const list = ok.filter(id => (used += P[id].w) <= room * VARIETY * share), brands = [...new Set((list.length ? list : ok.slice(0, 1)).map(id => P[id].brand || P[id].name))];
      const f = facingsBySales(list.length ? list : ok.slice(0, 1), room * share, sold, id => Math.max(1, Math.floor(widest / P[id].w)));
      let queue = brands.flatMap(b => Object.keys(f).filter(id => (P[id].brand || P[id].name) === b).sort((a, b) => sold(b) - sold(a)));
      const rows = shelves.map(s => {
        const blocks = []; let left = s.w;
        for (const id of queue) { const n = stackFits(P[id], s, 1) ? Math.min(f[id], Math.floor((left + .01) / P[id].w)) : 0; if (n) { blocks.push({ id, f: n }); f[id] -= n; left -= n * P[id].w; } }
        queue = queue.filter(id => f[id]);
        return blocks;
      });
      return { rows, on: new Set(rows.flatMap(r => r.map(b => b.id))), all: Object.keys(f).length };
    };
    // whole items don't fill a shelf to the end: plan a little less until every item has a place
    const { rows } = ok.length ? [1, .95, .9, .85, .8].map(pack).reduce((a, b) => (a.on.size === a.all ? a : b)) : { rows: shelves.map(() => []) };
    // in one section the tallest items go lowest
    shelves.forEach((s, i) => {
      if (i && shelves[i - 1].src === s.src) return;
      const at = shelves.flatMap((o, k) => (o.src === s.src ? [k] : [])), tall = r => Math.max(0, ...r.map(b => P[b.id].h)), low = at.map(k => rows[k]).sort((a, b) => tall(a) - tall(b));
      if (at.every((k, n) => shelves[k].w === s.w && tall(low[n]) <= shelves[k].h)) at.forEach((k, n) => { rows[k] = low[n]; });
    });
    const have = id => rows.reduce((t, r) => t + r.reduce((u, b) => u + (b.id === id ? b.f : 0), 0), 0);
    mine.forEach((x, i) => {
      const s = shelves[i], sh = x.sh; sh.blocks = rows[i];
      if (!sh.blocks.length) { const id = ok.filter(q => P[q].w <= s.w && stackFits(P[q], s, 1)).sort((a, b) => sold(b) / (have(b) || 1) - sold(a) / (have(a) || 1))[0]; if (id) sh.blocks.push({ id, f: 1 }); }
      for (let b; (b = sh.blocks.filter(q => shelfUsed(sh) + P[q.id].w <= s.w).sort((p, q) => sold(q.id) / have(q.id) - sold(p.id) / have(p.id))[0]);) b.f++;
    });
    const all = mine.flatMap(x => x.sh.blocks), used = new Set(all.map(b => b.id));
    out.placed += used.size; out.facings += all.reduce((t, b) => t + b.f, 0); out.bare += mine.filter(x => !x.sh.blocks.length).length;
    out.left.push(...ids.filter(id => !used.has(id)));
  });
  return out;
}

// The steps of an island are not all as wide: each one is filled as a section of its own. A view on the real shelves.
export const stepsOf = secs => secs.flatMap(s => s.shelves.some(sh => sh.w && sh.w !== s.w) ? s.shelves.map(sh => ({ w: wideOf(s, sh), shelves: [sh] })) : [s]);

export function autoFillDialog({ flow, holder, side, aisles = [holder], also = [], hist, onDone, label, defCats, scope, store }) {
  const secs = holder.sides[side];
  // products that already have a place in this store. also: ids on its other fixtures
  const others = aisles.filter(a => a !== holder);
  const unionOf = hs => { const set = new Set(also); hs.forEach(h => placedOn(h, flow).forEach(id => set.add(id))); return set; };
  const placed = unionOf([holder, ...others]);
  const offered = PIDS.map(id => P[id]).filter(p => fits(p, scope)), listed = offered.some(p => p.units);
  const cats = choices(offered, scope).filter(c => c.key !== 'all');
  const C = Object.fromEntries(cats.map(c => [c.key, c]));
  let mine = listed && store != null; // only what this store carries
  const may = p => !mine || carried(p, store);
  const free = k => offered.filter(p => C[k].has(p) && may(p) && !placed.has(p.id));
  const onAisle = new Set([holder, ...others].flatMap(h => [...placedOn(h, flow)]).map(id => P[id] && P[id].cat).filter(Boolean));
  const empty = secs.every(sec => sec.shelves.every(sh => !(sh.blocks || []).length));
  const st = state().stores[store], shared = listed && !!st && !!SCOPES[scope];
  dialog(`<h2>${icon('wand-sparkles')} Auto-fill ${esc(label || 'Side ' + side)}</h2>
    <div class="mut" style="margin:6px 0 16px;font-size:14px">Puts products that aren't on a shelf in this store yet onto the shelves, grouped by category and brand, then adds facings until each shelf is about 95% full. You can change anything afterwards, and Undo puts it back.</div>
    <div data-which><b style="font-size:14px">Which products?</b>
    <div class="af-cats">${cats.map(({ key: k, icon: ic, label: l }) => { const n = free(k).length; return `<label class="af-cat${n ? '' : ' off'}"><input type="checkbox" data-cat="${esc(k)}" ${n && (defCats ? defCats.includes(k) : onAisle.has(k)) ? 'checked' : ''} ${n ? '' : 'disabled'}>${ic ? icon(ic) : ''} ${esc(l)} <span class="tag">${n}</span></label>`; }).join('')}</div>
    ${mine ? `<label class="af-mine"><input type="checkbox" data-mine checked> Only products this store carries <span class="mut">· sold here in the last 8 weeks</span></label>` : ''}</div>
    <b style="font-size:14px">Layout</b>
    <div class="af-mode">
      <label><input type="radio" name="afs" value="retail" checked> <b>Retail rules</b> <span class="mut">· brand blocks down the shelves, tall items low, at least 2 facings, fills empty sections</span></label>
      <label><input type="radio" name="afs" value="simple"> Simple fill <span class="mut">· shelf by shelf, left to right</span></label>
      ${shared ? `<label><input type="radio" name="afs" value="sales"> Shelves by sales <span class="mut">· each category gets shelves by its share of this store's sales, only ${SCOPES[scope].toLowerCase()} items</span></label>
      <a class="af-plan" href="#/store/${esc(st.id)}/sales/${scope}" data-plan>See or change the shelves</a>` : ''}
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
    const mn = $('[data-mine]', d); if (mn) mn.addEventListener('change', () => { mine = mn.checked; $$('[data-cat]', d).forEach(x => { const n = free(x.dataset.cat).length; x.disabled = !n; if (!n) x.checked = false; x.parentNode.classList.toggle('off', !n); $('.tag', x.parentNode).textContent = n; }); sum(); });
    $$('[name=afs],[name=afm]', d).forEach(x => x.addEventListener('change', sum));
    const pl = $('[data-plan]', d); if (pl) pl.addEventListener('click', close);
    $('[data-x]', d).addEventListener('click', close);
    $('[data-ok]', d).addEventListener('click', () => {
      if (bySales()) {
        const over = $('[name=afm]:checked', d).value === 'clear', rows = salesOf(salesRows(), store, scope), plan = planOf(st, scope, rows);
        const here = secs.flatMap(s => s.shelves.map(sh => ({ s, sh }))), at = new Map(plan.slots.map((x, i) => [x.sh, plan.tiles[i]]));
        const flat = new Set(plan.units.flatMap(u => (u.lies ? u.secs.flatMap(s => s.shelves) : [])));
        // shelves that don't take part in the store's plan are shared out on their own
        const own = here.every(x => at.has(x.sh)) ? null : tilesFor(rows, here.length);
        const slots = here.map((x, i) => ({ ...x, key: own ? own[i] : at.get(x.sh), lies: flat.has(x.sh) }));
        hist.push();
        const pool = over ? unionOf([{ sides: Object.fromEntries(Object.entries(holder.sides).filter(([s]) => s !== side)) }, ...others]) : placed;
        if (over) secs.forEach(s => s.shelves.forEach(sh => { sh.blocks = []; }));
        const r = fillByPlan(slots, scope, store, pool);
        close(); onDone(r);
        toast(`Placed ${r.placed} products, ${r.facings} facings by sales. Undo to go back.`);
        return;
      }
      const ks = $$('[data-cat]:checked', d).map(x => x.dataset.cat);
      const clear = $('[name=afm]:checked', d).value === 'clear';
      const pool = clear ? unionOf([{ sides: Object.fromEntries(Object.entries(holder.sides).filter(([s]) => s !== side)) }, ...others]) : placed;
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
        const gaps = fillSecs(list, bestThatFit(rest, list, store, 1, .7));
        r.placed += gaps.placed; r.facings += gaps.facings;
        r.left = [];
        skipped = rest.length - gaps.placed;
      }
      r.facings += fillBare(list, ks.flatMap(k => offered.filter(p => C[k].has(p) && may(p)).map(p => p.id)), store, bare);
      if (flow) { // products already there may reach into the next section
        r.facings -= trimRows(secs, wide, b => !old.has(b));
        const cut = cutRows(secs, wide); r.facings -= cut.facings; r.placed -= cut.gone.length; r.left.push(...cut.gone);
      }
      close();
      onDone(r);
      toast(`Placed ${r.placed} products, ${r.facings} facings${r.left.length + skipped ? `. ${r.left.length + skipped} didn't fit` : ''}. Undo to go back.`);
    });
  });
}
