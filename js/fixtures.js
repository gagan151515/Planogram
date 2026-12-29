// The coolers and fridges of a store, one entry for each one on the map, so what opens has the same
// sections as the map shows. All cooler doors are saved in one list, and so are all fridge sections:
// a fixture is its own part of that list, in the order of the layout. No DOM here.
import { firstNo, lookOf, isOff, aislesOf, isBend, runLen, sizeDry } from './plan.js';
import { endsOf, newIce } from './ends.js';
import { islandSecs } from './islands.js';
import { idsOn } from './flow.js';

// [{ kind, no, path, title, look, it, secs() }]: path goes in the address (cooler/2). A store with
// no real layout yet has one cooler wall and one multideck (path without a number).
export function fixturesOf(st) {
  const lists = { cooler: () => st.cooler.doors, multideck: () => st.multideck.sides.A }, out = [];
  Object.entries(lists).forEach(([kind, list]) => {
    if (!st.plan) { out.push({ kind, no: 0, path: kind, title: kind === 'cooler' ? 'Cooler wall' : 'Multideck', look: lookOf({ kind }), it: null, secs: list }); return; }
    const items = st.plan.items.filter(it => it.kind === kind);
    items.forEach((it, i) => {
      const a = firstNo(st.plan, it) - 1;
      out.push({ kind, no: i + 1, path: `${kind}/${i + 1}`, title: it.name || (kind === 'cooler' ? 'Cooler' : 'Multideck') + (items.length > 1 ? ` ${i + 1}` : ''), look: lookOf(it), it, secs: () => list().slice(a, a + it.n) });
    });
  });
  return out.filter(f => f.secs().length && !(f.it && isOff(f.it)));
}
export const findFixture = (st, kind, no) => { const l = fixturesOf(st).filter(f => f.kind === kind); return l.find(f => f.no === no) || (no && l.some(f => f.no) ? undefined : l[0]); };
// Every product that has a place in the store: aisles, coolers, freezers, endcaps and islands share one list, so a
// product goes in one spot. A promo endcap is left out, it shows the shared design. but: sections to leave out.
export const placedIn = (st, widthOf, but = []) => new Set([
  ...[...fixturesOf(st).flatMap(f => f.kind === 'cooler' ? f.secs().map(d => [d]) : [f.secs()]), ...st.aisles.flatMap(a => Object.values(a.sides))]
    .filter(l => !l.some(s => but.includes(s))).flatMap(l => idsOn(l, widthOf)),
  ...[...endsOf(st).filter(e => e.rec && !e.rec.promo).flatMap(e => e.rec.sides.A), ...islandSecs(st)].filter(s => !but.includes(s)).flatMap(s => s.shelves.flatMap(sh => sh.blocks.map(b => b.id))),
]);
// Every shelf of the store. A promo endcap is left out: it shows the shared design.
const shelvesOf = st => [...fixturesOf(st).flatMap(f => f.secs()), ...st.aisles.flatMap(a => Object.values(a.sides).flat()), ...endsOf(st).filter(e => e.rec && !e.rec.promo).flatMap(e => e.rec.sides.A), ...islandSecs(st)].flatMap(s => s.shelves);
export const spotsIn = st => shelvesOf(st).reduce((t, sh) => t + sh.blocks.length, 0);
// Takes every product off the store. undo() puts them back, as long as the store is still empty and has the same shelves (can()).
export function clearStore(st) {
  const was = shelvesOf(st).filter(sh => sh.blocks.length).map(sh => [sh, sh.blocks]);
  was.forEach(([sh]) => { sh.blocks = []; });
  const can = () => { const now = new Set(shelvesOf(st)); return !spotsIn(st) && was.every(([sh]) => now.has(sh)); };
  return { can, undo: () => can() && (was.forEach(([sh, b]) => { sh.blocks = b; }), true) };
}
export const aisleItem = (st, num) => st.plan ? aislesOf(st.plan)[num - 1] || null : null;

// Change how many shelves hang above a glass-top freezer, on both sides. The freezer itself is always the lowest
// shelf. Returns false, and changes nothing, if a shelf that would come off is in use.
export function setAbove(aisle, n) {
  const secs = [...aisle.sides.A, ...aisle.sides.B], off = s => Math.max(0, s.shelves.length - n - 1);
  if (secs.some(s => s.shelves.slice(0, off(s)).some(sh => sh.blocks.length))) return false;
  secs.forEach(s => { s.shelves.splice(0, off(s)); while (s.shelves.length < n + 1) s.shelves.unshift({ ...s.shelves[0], blocks: [] }); });
  return true;
}

// Once: the glass coolers of LFM Pitt Meadows and both LFM Maple Ridge stores are glass freezers. Their open coolers, counter and islands
// stay as they are.
export function glassFreezers(st) {
  if (!['s3', 's4', 's5'].includes(st.id) || !st.plan || st.glassIce) return false;
  [st.planDraft, st.plan].forEach(plan => plan && plan.items.filter(it => it.kind === 'cooler').forEach(it => {
    it.goods = 'frozen'; it.name = (it.name || 'Glass freezer').replace(/cooler/i, m => (m[0] === 'C' ? 'Freezer' : 'freezer'));
  }));
  st.cooler.doors.forEach(d => { d.zone = 'Frozen'; });
  return st.glassIce = true;
}

// Once: the open cooler on the right wall of LFM Maple Ridge (207 St) is for produce only. It starts switched off.
export function produceCooler(st) {
  if (st.id !== 's4' || !st.plan || st.produceCold) return false;
  const l = st.plan.items.filter(it => it.kind === 'multideck'), right = l.filter(it => it.x > st.plan.w * .6).sort((a, b) => b.x - a.x);
  const it = l.find(o => /produce/i.test(o.name || '')) || right[0];
  if (it) [st.planDraft, st.plan].forEach(plan => plan && plan.items.filter(o => o.id === it.id && o.kind === it.kind).forEach(o => {
    o.goods = 'produce'; o.idle = true; if (!/produce/i.test(o.name || '')) o.name = 'Produce cooler';
  }));
  return st.produceCold = true;
}

// Once per frozen island: it was drawn as one long freezer. In the store it is separate units on both long sides, one
// more turned sideways across each end, and 2 dry shelves over the units in the middle. capD on the layout item says it is done.
// Its products move along: what no longer fits on the freezers of a side goes in the unit at that end.
const UNIT = 223.5; // cm, GUESS: 3 units per side in the photos of Pitt Meadows, on a layout length that is a guess too
export function frozenUnits(st, widthOf) {
  let did = false;
  [st.planDraft, st.plan].forEach(plan => plan && plan.items.forEach(it => {
    const deep = it.dep / 2, mid = it.kind === 'aisle' ? runLen(it) - it.dep : 0;
    if (mid < UNIT / 2 || isBend(it) || it.capD || it.capA || it.capB || it.sides === 1 || lookOf(it) !== 'freezer') return;
    const n = Math.max(1, Math.round(mid / UNIT)), a = plan === st.plan && st.aisles[aislesOf(plan).indexOf(it)];
    Object.assign(it, { n, secW: mid / n, shelves: Math.max(3, it.shelves), capA: true, capB: true, capD: deep });
    it[it.v ? 'y' : 'x'] += deep;
    did = true;
    if (a) ['A', 'B'].forEach(q => {
      const old = a.sides[q], ice = old.flatMap(s => s.shelves[s.shelves.length - 1].blocks), dry = old.flatMap(s => s.shelves.slice(0, -1)).flatMap(sh => sh.blocks);
      const secs = a.sides[q] = sizeDry(it, Array.from({ length: n }, () => ({ w: it.secW, shelves: Array.from({ length: it.shelves }, () => ({ h: it.shelfH, blocks: [] })) }))), end = newIce(it.dep);
      const lay = (blocks, spots) => { // [[shelf, cm]]: fill one after the other, the last one takes the rest
        let i = 0, used = 0;
        blocks.forEach(b => { const w = widthOf(b.id) * b.f; while (i < spots.length - 1 && used + w > spots[i][1]) { i++; used = 0; } spots[i][0].blocks.push(b); used += w; });
      };
      lay(ice, [...secs.map(s => [s.shelves[it.shelves - 1], s.w]), [end.sides.A[0].shelves[0], it.dep]]);
      lay(dry, Array.from({ length: it.shelves - 1 }, (_, i) => it.shelves - 2 - i).flatMap(i => secs.map(s => [s.shelves[i], s.shelves[i].w || s.w])));
      if (end.sides.A[0].shelves[0].blocks.length) a.ends = { ...a.ends, [q]: end };
    });
  }));
  return did;
}
