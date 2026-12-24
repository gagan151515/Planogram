// The endcaps of a store: both ends of every aisle, and endcaps that stand on their own in the layout.
// Each one is regular (its own planogram) unless the store picks it as a promo endcap, which holds the
// shared promo endcap design (#/endcap). Records are made when an endcap is first used:
//   aisle.ends = { A, B } (A = top or left end, B = bottom or right end, unless the layout was turned: endAt in js/plan.js), st.ends = [own-standing ones]
//   record = { promo?: true, sides: { A: [section] } }. No DOM here.
import { aislesOf, endcapsOf, endAt } from './plan.js';

const W = 121.92;                          // 4 ft
export const endShelfH = n => 213 / n - 4; // cm, GUESS: 7 ft endcap split evenly, as on the promo endcap
const newEnd = (n = 6) => ({ sides: { A: [{ w: W, shelves: Array.from({ length: n }, () => ({ h: endShelfH(n), blocks: [] })) }] } }); // GUESS: 6 shelves

// [{ key, title, name, rec, make }]: key goes in the address (4A, or E1 for one that stands on its own),
// rec is null until the endcap is used, make() returns the record and creates it if needed.
export function endsOf(st) {
  const out = [], items = st.plan ? aislesOf(st.plan) : null;
  st.aisles.forEach((a, i) => {
    const it = items ? items[i] : { v: true, capA: true, capB: true };
    ['A', 'B'].forEach(q => {
      if (!it || !it['cap' + q]) return;
      const far = q === endAt(it, true), where = it.v ? (far ? 'bottom' : 'top') : (far ? 'right' : 'left');
      out.push({
        key: a.num + q, title: `Aisle ${a.num} · ${where} end`, name: a.name || '',
        rec: a.ends && a.ends[q] || null,
        make() { a.ends = a.ends || {}; return a.ends[q] = a.ends[q] || newEnd(); },
      });
    });
  });
  (st.plan ? endcapsOf(st.plan) : []).forEach((it, i) => out.push({
    key: 'E' + (i + 1), title: it.name || `Endcap ${i + 1}`, name: '',
    rec: st.ends && st.ends[i] || null,
    make() { st.ends = st.ends || []; while (st.ends.length <= i) st.ends.push(null); return st.ends[i] = st.ends[i] || newEnd(); },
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
