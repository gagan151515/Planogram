// The card for a name under Add in the layout editor: the empty shelves you get, drawn the way they open.
import { bayHTML } from './shelves.js';
import { endShelfH, COLD } from './ends.js';
import { totalH } from './heights.js';
import { lookOf, openTop } from './plan.js';

// Fixtures drawn as one connected run, like the real ones. Heights in px of the parts around the shelves (same as in css/app.css):
// top edge, base, and the sliding lids above the freezer.
export const RUN = { shelves: [6, 20, 0], glass: [14, 14, 0], fridge: [22, 30, 0], counter: [24, 38, 0], freezer: [0, 46, 44], case: [20, COLD.deck, 0] }, LIP = 10; // px, but cm for the black case: it is drawn to scale

const K = 2; // px per cm it is drawn at, before the card makes it fit
const bays = it => Array.from({ length: it.n || 1 }, () => ({ w: it.secW || it.len, shelves: Array.from({ length: it.shelves || 6 }, () => ({ h: it.shelfH || endShelfH(6), blocks: [] })) }));

// One side of a new fixture: { secs, look, flow, own, one, cold }. null = it has no shelves (a checkout, the entrance, an area).
function sideOf(it) {
  const look = lookOf(it);
  if (it.kind === 'aisle') {
    if (look !== 'freezer') return { secs: bays(it), look: '', flow: true, own: true };
    return { secs: bays(it).map(s => ({ ...s, shelves: s.shelves.slice(-1) })), look, flow: true }; // the shelves above it open apart
  }
  if (it.kind === 'cooler') return { secs: bays(it), look: 'glass' };
  if (it.kind === 'multideck') return { secs: bays(it), look, flow: true };
  if (it.kind === 'coldcap') return { secs: [{ w: it.len, shelves: COLD.spaces.map(h => ({ h, blocks: [] })) }], cold: true, own: true, one: true };
  if (it.kind === 'endcap') return { secs: [{ w: 121.92, shelves: Array.from({ length: 6 }, () => ({ h: endShelfH(6), blocks: [] })) }], one: true };
  return null;
}

// At K px per cm. Same boxes and classes as js/editors.js, without the buttons.
export function emptyShelves(it) {
  const r = sideOf(it);
  return r ? drawShelves({ ...r, open: openTop(it) }) : '';
}
// Shelves with what is on them, only to look at.
export function drawShelves(r) {
  const { secs, look } = r, n = secs[0].shelves.length, tall = totalH(secs[0]), rowH = K * tall / n + LIP;
  const sum = look ? RUN[look].reduce((t, x) => t + x) * (look === 'case' ? K : 1) : 0;
  const h = r.cold ? (tall + 20 + COLD.deck) * K + LIP * n : rowH * n + (r.own ? 26 : look ? sum : 44);
  const cls = `secs${look ? ` run look-${look}` : ''}${r.open ? ' open-top' : ''}${r.flow ? ' flow' : ''}${r.one ? ' one' : ''}${r.own ? ' own' : ''}${r.cold ? ' look-cold' : ''}`;
  return `<div class="lay-real"><div><div class="${cls}" style="--k:${K};--row:${rowH}px;--base:0">${secs.map((s, i) => `<div class="sec" style="flex:0 0 ${s.w * K}px;height:${h}px"><div class="box">${bayHTML(s, i, { own: r.own, flow: r.flow ? secs : null, gauge: false, nox: true })}</div></div>`).join('')}</div></div></div>`;
}
