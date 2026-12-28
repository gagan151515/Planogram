// The card in the layout editor for a name (Aisle, Cooler, ...): the shelves that stand in this store under that name, with
// their products, drawn the way they open. Read only. Nothing placed yet = the same shelves, empty.
import { state, widthOf } from './data.js';
import { esc } from './util.js';
import { bayHTML } from './shelves.js';
import { ecViewHTML } from './ecview.js';
import { endsOf, endShelfH, COLD } from './ends.js';
import { islandsOf, sideNames, STEPS } from './islands.js';
import { totalH } from './heights.js';
import { cutRows } from './flow.js';
import { addKind, aislesOf, endcapsOf, endcapKey, isShelving, lookOf, ownHeights, realFixtures, runOf, titleOf } from './plan.js';

// Fixtures drawn as one connected run, like the real ones. Heights in px of the parts around the shelves (same as in css/app.css):
// top edge, base, and the sliding lids above the freezer.
export const RUN = { shelves: [6, 20, 0], glass: [14, 14, 0], fridge: [22, 30, 0], counter: [24, 38, 0], freezer: [0, 46, 44], case: [20, COLD.deck, 0] }, LIP = 10; // px, but cm for the black case: it is drawn to scale

const K = 2; // px per cm it is drawn at, before the card makes it fit
const items = secs => secs.reduce((t, s) => t + s.shelves.reduce((u, sh) => u + sh.blocks.length, 0), 0);
const fresh = it => Array.from({ length: it.n || 1 }, () => ({ w: it.secW || it.len, shelves: Array.from({ length: it.shelves || 6 }, () => ({ h: it.shelfH || endShelfH(6), blocks: [] })) }));

// What a fixture holds: [{ label, secs, look, flow, own }], one for each side. An empty side only counts when all are empty.
function rowsOf(st, it) {
  const real = realFixtures(st), look = lookOf(it), rows = [], add = (label, secs, o) => { if (secs && secs.length) rows.push({ label, secs, ...o }); };
  if (it.kind === 'aisle') {
    const a = it.from && st.aisles[it.from - 1], ice = real && look === 'freezer', own = !ice && ownHeights(st);
    const part = (secs, dry) => secs.map(s => ({ ...s, shelves: s.shelves.filter((sh, i, l) => dry === i < l.length - 1) })).filter(s => s.shelves.length);
    (it.sides === 1 ? ['A'] : ['A', 'B']).forEach(q => {
      const secs = a ? a.sides[q] : fresh(it), side = it.sides === 1 ? '' : `Side ${q}`;
      if (!ice) { add(side, secs, { look: own ? '' : 'shelves', flow: true, own }); return; }
      add(side && side + ' · frozen', part(secs, false), { look, flow: true }); add(side && side + ' · dry on top', part(secs, true), { look: 'shelves look-open', flow: true });
    });
  } else if (it.kind === 'cooler') add('', it.from ? st.cooler.doors.slice(it.from - 1, it.from - 1 + it.had) : fresh(it), { look: 'glass' });
  else if (it.kind === 'multideck') add('', it.from ? st.multideck.sides.A.slice(it.from - 1, it.from - 1 + it.had) : fresh(it), { look: real || it.look === 'case' ? look : 'shelves', flow: true });
  else if (it.kind === 'box') {
    const x = islandsOf(st).find(i => i.id === it.id), step = x && STEPS[x.look];
    if (x && x.rec) Object.entries(sideNames(it)).forEach(([q, l]) => add(l, x.rec.sides[q], { step, isle: x.look, own: true }));
  } else if (it.kind === 'endcap' || it.kind === 'coldcap') {
    const e = st.plan && endcapsOf(st.plan).some(o => o.id === it.id) && endsOf(st).find(x => x.key === endcapKey(st.plan, st.plan.items.find(o => o.id === it.id)));
    return endRows(e, it.kind === 'coldcap');
  }
  const full = rows.filter(r => items(r.secs));
  return full.length ? full : rows.slice(0, 1);
}
function endRows(e, cold) {
  if (e && e.rec && e.rec.promo) return [{ label: 'The promo endcap', promo: true, secs: [] }];
  return [{ label: '', secs: e && e.rec ? e.rec.sides.A : [cold ? { w: COLD.w, shelves: COLD.spaces.map(h => ({ h, blocks: [] })) } : { w: 121.92, shelves: Array.from({ length: 6 }, () => ({ h: endShelfH(6), blocks: [] })) }], cold, own: cold, one: true }];
}

// One side, at K px per cm. Same boxes and classes as js/editors.js, without the buttons.
function rowHTML(r) {
  if (r.promo) return ecViewHTML(state().endcap);
  const secs = JSON.parse(JSON.stringify(r.secs)), n = secs[0].shelves.length, big = Math.max(...secs.map(s => totalH(s) * K + LIP * s.shelves.length));
  if (!r.one && !r.step) (r.flow ? [secs] : secs.map(s => [s])).forEach(l => cutRows(l, widthOf)); // only what fits, as when it is opened
  const look = r.look && r.look.split(' ')[0], sum = look ? RUN[look].reduce((t, x) => t + x) * (look === 'case' ? K : 1) : 0;
  const avg = totalH(secs[0]) / n, rowH = K * avg + LIP;
  const h = r.cold ? (totalH(secs[0]) + 20 + COLD.deck) * K + LIP * n : r.step ? (totalH(secs[0]) + 6 + r.step.base) * K + LIP * n : r.own ? big + 26 : look ? rowH * n + sum : big + 44;
  const cls = `secs${look ? ` run look-${r.look}` : ''}${r.flow ? ' flow' : ''}${r.one || r.step ? ' one' : ''}${r.own ? ' own' : ''}${r.cold ? ' look-cold' : ''}${r.step ? ` look-steps look-${r.isle}${r.step.well ? ' well' : ''}` : ''}`;
  return `<div class="${cls}" style="--k:${K};--row:${rowH}px;--base:${r.step ? r.step.base : 0}">${secs.map((s, i) => `<div class="sec" style="flex:0 0 ${s.w * K}px;height:${h}px"><div class="box">${bayHTML(s, i, { own: r.own, flow: r.flow ? secs : null, gauge: false })}</div></div>`).join('')}</div>`;
}
const draw = rows => rows.slice(0, 2).map(r => `<figure>${r.label ? `<figcaption>${esc(r.label)}</figcaption>` : ''}<div class="lay-real"><div>${rowHTML(r)}</div></div></figure>`).join('');
const say = n => n ? `${n} product${n > 1 ? 's' : ''} placed` : 'Nothing placed on it yet';
const nameOf = (plan, it) => { const t = titleOf(plan, it); return isShelving(it) && it.name && it.name !== t ? `${t} · ${it.name}` : t; };
const total = rows => rows.reduce((t, r) => t + (r.promo ? state().endcap.items.length : items(r.secs)), 0);

// One fixture of the layout: { title, note, html }.
export function placedOn(st, plan, it) {
  const rows = rowsOf(st, it);
  return rows.length ? { title: nameOf(plan, it), note: say(total(rows)), html: draw(rows) } : null;
}
// A name under Add: the one of that kind in this store that holds the most, and how many there are. make = a new one, for when
// there is none. html is empty for what has no shelves (a checkout, the entrance, an area).
export function placedAs(st, plan, k, make) {
  let list = (k === 'aisle' || k === 'wall' || k === 'freezer' ? aislesOf(plan) : plan.items).filter(it => addKind(it) === k).map(it => ({ title: nameOf(plan, k === 'bend' ? runOf(plan, it).find(o => aislesOf(plan).includes(o)) || it : it), rows: rowsOf(st, it) }));
  if (k === 'endcap') list = list.concat(endsOf(st).filter(e => !e.cold && !e.ice && /^\d/.test(e.key)).map(e => ({ title: e.title, rows: endRows(e) })));
  const best = list.reduce((p, x) => !p || total(x.rows) > total(p.rows) ? x : p, null);
  if (!best) return { note: 'None on this layout yet', html: draw(rowsOf(st, make)) };
  return { note: `${best.title}${best.rows.length ? ` · ${say(total(best.rows)).toLowerCase()}` : ''}`, more: list.length - 1, html: draw(best.rows) };
}
