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

// Fill shelves that each have a category (js/share.js). slots: [{ s: section, sh: shelf, key, lies }], in order. taken: products that
// already have a place. Only empty shelves are filled. Per category: brand blocks first, then the next best sellers in the gaps,
// then more facings, so every shelf is full and keeps to its own category.
export function fillByPlan(slots, scope, store, taken) {
  const by = new Map(), out = { placed: 0, facings: 0, left: [], bare: 0 };
  slots.forEach(x => { if (!x.sh.blocks.length && x.key) by.set(x.key, [...(by.get(x.key) || []), x]); });
  by.forEach((mine, key) => {
    const sold = id => P[id].units[store];
    const ids = PIDS.filter(id => carried(P[id], store) && !taken.has(id) && keyOf(P[id].cat, P[id].sub, scope) === key)
      .sort((a, b) => (P[a].brand || '').localeCompare(P[b].brand || '') || P[a].name.localeCompare(P[b].name));
    // the shelves of one section as a section of their own. In a freezer items lie flat, so their height doesn't count.
    const secs = [];
    mine.forEach(x => {
      const w = wideOf(x.s, x.sh), last = secs[secs.length - 1], view = { h: x.lies ? 999 : x.sh.h || 34, blocks: x.sh.blocks };
      if (last && last.src === x.s && last.w === w) last.shelves.push(view); else secs.push({ src: x.s, w, shelves: [view] });
      x.view = view;
    });
    fillRetail(secs, pickForShelves(ids, secs, store, fillRetail, 2));
    const on = new Set(secs.flatMap(s => s.shelves.flatMap(sh => sh.blocks.map(b => b.id))));
    fillSecs(secs, bestThatFit(ids.filter(id => !on.has(id)), secs, store, 1, .7));
    // more shelves than products: a best seller gets a second spot in its own category
    const best = ids.slice().sort((a, b) => sold(b) - sold(a));
    let n = 0;
    secs.forEach(s => s.shelves.forEach(sh => {
      if (!sh.blocks.length) { const fit = best.filter(id => P[id].w <= s.w && stackFits(P[id], sh, 1)); if (fit.length) sh.blocks.push({ id: fit[n++ % fit.length], f: 1 }); }
      for (let grew = true; grew;) { grew = false; for (const b of sh.blocks) if (shelfUsed(sh) + P[b.id].w <= s.w) { b.f++; grew = true; } }
    }));
    mine.forEach(x => { x.sh.blocks = x.view.blocks; });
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
      const old = new Set(clear ? [] : secs.flatMap(sec => sec.shelves.flatMap(sh => sh.blocks)));
      const r = fill(list, order, { clear });
      if (listed && fill === fillRetail) { // brand blocks leave shelves empty here and there: the next best sellers go there
        const on = new Set(secs.flatMap(x => x.shelves.flatMap(sh => sh.blocks.map(b => b.id)))), rest = all.filter(id => !on.has(id));
        const gaps = fillSecs(list, bestThatFit(rest, list, store, 1, .7));
        r.placed += gaps.placed; r.facings += gaps.facings;
        r.left = [];
        skipped = rest.length - gaps.placed;
      }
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
