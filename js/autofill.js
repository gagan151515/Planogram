// Auto-fill for aisle planograms: put the products that aren't on the aisle yet onto the shelves,
// grouped by category then brand, and add facings until each shelf is about 95% full.
// The result is a starting point: everything stays editable, and Undo goes back in one step.
import { icon } from './icons.js';
import { P, PIDS, CATS, shelfUsed } from './data.js';
import { esc, $, $$, dialog, toast } from './util.js';
import { stackFits } from './shelves.js';

const TARGET = .95;

const placedOn = holder => {
  const set = new Set();
  Object.values(holder.sides).forEach(ss => ss.forEach(sec => sec.shelves.forEach(sh => (sh.blocks || []).forEach(b => set.add(b.id)))));
  return set;
};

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

export function autoFillDialog({ holder, side, hist, onDone }) {
  const secs = holder.sides[side];
  const placed = placedOn(holder);
  const cats = CATS.filter(([k]) => k !== 'all');
  const free = k => PIDS.filter(id => P[id].cat === k && !placed.has(id));
  const onAisle = new Set([...placed].map(id => P[id] && P[id].cat).filter(Boolean));
  const empty = secs.every(sec => sec.shelves.every(sh => !(sh.blocks || []).length));
  dialog(`<h2>${icon('wand-sparkles')} Auto-fill Side ${esc(side)}</h2>
    <div class="mut" style="margin:6px 0 16px;font-size:14px">Puts products that aren't on this aisle yet onto the shelves, grouped by category and brand, then adds facings until each shelf is about 95% full. You can change anything afterwards, and Undo puts it back.</div>
    <b style="font-size:14px">Which products?</b>
    <div class="af-cats">${cats.map(([k, ic, l]) => { const n = free(k).length; return `<label class="af-cat${n ? '' : ' off'}"><input type="checkbox" data-cat="${k}" ${n && onAisle.has(k) ? 'checked' : ''} ${n ? '' : 'disabled'}>${icon(ic)} ${esc(l)} <span class="tag">${n}</span></label>`; }).join('')}</div>
    <b style="font-size:14px">Shelves</b>
    <div class="af-mode">
      <label><input type="radio" name="afm" value="keep" ${empty ? '' : 'checked'}> Keep what's there, fill the empty space</label>
      <label><input type="radio" name="afm" value="clear" ${empty ? 'checked' : ''}> Start this side over</label>
    </div>
    <div class="foot"><span class="mut" style="font-size:13px" data-afsum></span><span class="row"><button class="pill flat" data-x>Cancel</button><button class="pill ac" data-ok>${icon('wand-sparkles')} Auto-fill</button></span></div>`, (d, close) => {
    const sum = () => {
      const ks = $$('[data-cat]:checked', d).map(x => x.dataset.cat);
      const n = ks.reduce((t, k) => t + free(k).length, 0);
      $('[data-afsum]', d).textContent = n ? `${n} products to place` : 'Tick at least one category';
      $('[data-ok]', d).disabled = !n;
    };
    $$('[data-cat]', d).forEach(x => x.addEventListener('change', sum)); sum();
    $('[data-x]', d).addEventListener('click', close);
    $('[data-ok]', d).addEventListener('click', () => {
      const ks = $$('[data-cat]:checked', d).map(x => x.dataset.cat);
      const clear = $('[name=afm]:checked', d).value === 'clear';
      const pool = clear ? new Set([...placedOn({ sides: Object.fromEntries(Object.entries(holder.sides).filter(([s]) => s !== side)) })]) : placed;
      const order = ks.flatMap(k => PIDS.filter(id => P[id].cat === k && !pool.has(id))
        .sort((a, b) => (P[a].brand || '').localeCompare(P[b].brand || '') || P[a].name.localeCompare(P[b].name)));
      hist.push();
      const r = fillSecs(secs, order, { clear });
      close();
      onDone(r);
      toast(`Placed ${r.placed} products, ${r.facings} facings${r.left.length ? `. ${r.left.length} didn't fit` : ''}. Undo to go back.`);
    });
  });
}
