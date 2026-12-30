// The endcaps of a store: both ends of every aisle, and endcaps that stand on their own in the layout.
// Each one is regular (its own planogram) unless the store picks it as a promo endcap, which holds the
// shared promo endcap design (#/endcap). Records are made when an endcap is first used:
//   aisle.ends = { A, B } (A = top or left end, B = bottom or right end, unless the layout was turned: endAt in js/plan.js), st.ends = [own-standing ones]
//   record = { promo?: true, sides: { A: [section] } }. No DOM here.
import { aislesOf, endcapsOf, endcapKey, titleOf, endAt, iceCode, lookOf, openTop } from './plan.js';

const W = 121.92;                          // 4 ft
export const endShelfH = n => 213 / n - 4; // cm, GUESS: 7 ft endcap split evenly, as on the promo endcap
const newEnd = (n = 6) => ({ sides: { A: [{ w: W, shelves: Array.from({ length: n }, () => ({ h: endShelfH(n), blocks: [] })) }] } }); // GUESS: 6 shelves

// Cooler endcap, HALO LF18HS-M01: 4 adjustable shelves 40 cm deep above the base deck. Only the outside size is in the
// spec sheet's table; the spaces between the shelves were read off its side drawing (est) and can be typed over.
// GUESS: the shelves are as wide as the listed 1875 mm.
export const COLD = { w: 187.5, h: 206, deck: 38.4, lip: 49.8, shelfDep: 40, spaces: [32, 25.5, 25.5, 25.5, 28.5] };
const newCold = () => ({ cold: true, sides: { A: [{ w: COLD.w, shelves: COLD.spaces.map(h => ({ h, blocks: [], est: 'photo' })) }] } });

// The sideways freezer across the end of a frozen island: one freezer shelf, as wide as the island.
export const newIce = (w, h = 34) => ({ sides: { A: [{ w, shelves: [{ h, blocks: [] }] }] } });
export const isIce = it => !!it && !!it.capD && lookOf(it) === 'freezer';

// [{ key, title, name, rec, make }]: key goes in the address (4A, or E1 for one that stands on its own),
// cold = an open cooler, ice = the end of a frozen island (neither can be a promo endcap),
// rec is null until the endcap is used, make() returns the record and creates it if needed.
export function endsOf(st) {
  const out = [], items = st.plan ? aislesOf(st.plan) : null;
  st.aisles.forEach((a, i) => {
    const it = items ? items[i] : { v: true, capA: true, capB: true };
    ['A', 'B'].forEach(q => {
      if (!it || !it['cap' + q]) return;
      const far = q === endAt(it, true), where = it.v ? (far ? 'bottom' : 'top') : (far ? 'right' : 'left');
      const ice = isIce(it);
      out.push({
        key: a.num + q, title: ice ? `${a.name || `Aisle ${a.num}`} · ${iceCode(st.plan, it, 'end', q)}` : `Aisle ${a.num} · ${where} end`, name: a.name || '', ice, open: openTop(it),
        rec: a.ends && a.ends[q] || null,
        make() { a.ends = a.ends || {}; const rec = a.ends[q] = a.ends[q] || (ice ? newIce(it.dep, it.shelfH) : newEnd()); if (ice) rec.sides.A[0].w = it.dep; return rec; },
      });
    });
  });
  (st.plan ? endcapsOf(st.plan) : []).forEach((it, i) => out.push({
    key: endcapKey(st.plan, it), title: it.kind === 'coldcap' ? titleOf(st.plan, it) : it.name || `Endcap ${endcapKey(st.plan, it).slice(1)}`, name: '', cold: it.kind === 'coldcap',
    rec: st.ends && st.ends[i] || null,
    make() { st.ends = st.ends || []; while (st.ends.length <= i) st.ends.push(null); return st.ends[i] = st.ends[i] || (it.kind === 'coldcap' ? newCold() : newEnd()); },
  }));
  return out;
}
export const findEnd = (st, key) => endsOf(st).find(e => e.key === key);

// Change how many shelves an endcap has. Only empty shelves at the bottom come off: returns false if one is in use.
export function setShelves(rec, n) {
  const sec = rec.sides.A[0];
  if (sec.shelves.slice(n).some(sh => sh.blocks.length)) return false;
  sec.shelves.length = Math.min(sec.shelves.length, n);
  while (sec.shelves.length < n) sec.shelves.push({ h: 0, blocks: [] });
  sec.shelves.forEach(sh => { sh.h = endShelfH(n); });
  return true;
}
