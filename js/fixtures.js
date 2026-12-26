// The coolers and fridges of a store, one entry for each one on the map, so what opens has the same
// sections as the map shows. All cooler doors are saved in one list, and so are all fridge sections:
// a fixture is its own part of that list, in the order of the layout. No DOM here.
import { firstNo, lookOf, aislesOf, realFixtures } from './plan.js';
import { endsOf } from './ends.js';
import { idsOn } from './flow.js';

// [{ kind, no, path, title, look, it, secs() }]: path goes in the address (cooler/2). A store with
// no real layout yet has one cooler wall and one multideck (path without a number). Glass coolers open one by one in
// every store, but fridges only in the stores in realFixtures: the others keep all their bays in one multideck.
export function fixturesOf(st) {
  const lists = { cooler: () => st.cooler.doors, multideck: () => st.multideck.sides.A }, out = [];
  Object.entries(lists).forEach(([kind, list]) => {
    const real = kind === 'cooler' || realFixtures(st);
    if (!st.plan || !real) {
      if (list().length) out.push({ kind, no: 0, path: kind, title: kind === 'cooler' ? 'Cooler wall' : 'Multideck', look: real ? lookOf({ kind }) : 'shelves', it: null, secs: list });
      return;
    }
    const items = st.plan.items.filter(it => it.kind === kind);
    items.forEach((it, i) => {
      const a = firstNo(st.plan, it) - 1;
      out.push({ kind, no: i + 1, path: `${kind}/${i + 1}`, title: it.name || (kind === 'cooler' ? 'Cooler' : 'Multideck') + (items.length > 1 ? ` ${i + 1}` : ''), look: lookOf(it), it, secs: () => list().slice(a, a + it.n) });
    });
  });
  return out.filter(f => f.secs().length);
}
export const findFixture = (st, kind, no) => { const l = fixturesOf(st).filter(f => f.kind === kind); return l.find(f => f.no === no) || (no && l.some(f => f.no) ? undefined : l[0]); };
// The products in any cooler of the store: glass doors, open coolers and cooler endcaps. A product goes in one of them.
// but: sections to leave out.
export const coolerIds = (st, widthOf, but = []) => new Set([
  ...fixturesOf(st).flatMap(f => f.kind === 'cooler' ? f.secs().map(d => [d]) : [f.secs()]).filter(l => !l.some(s => but.includes(s))).flatMap(l => idsOn(l, widthOf)),
  ...endsOf(st).filter(e => e.cold && e.rec).flatMap(e => e.rec.sides.A).filter(s => !but.includes(s)).flatMap(s => s.shelves.flatMap(sh => sh.blocks.map(b => b.id))),
]);
export const aisleItem = (st, num) => st.plan ? aislesOf(st.plan)[num - 1] || null : null;

// Change how many shelves hang above a glass-top freezer, on both sides. The freezer itself is always the lowest
// shelf. Returns false, and changes nothing, if a shelf that would come off is in use.
export function setAbove(aisle, n) {
  const secs = [...aisle.sides.A, ...aisle.sides.B], off = s => Math.max(0, s.shelves.length - n - 1);
  if (secs.some(s => s.shelves.slice(0, off(s)).some(sh => sh.blocks.length))) return false;
  secs.forEach(s => { s.shelves.splice(0, off(s)); while (s.shelves.length < n + 1) s.shelves.unshift({ h: s.shelves[0].h, blocks: [] }); });
  return true;
}
