// Heat map of a store: what every shelf section sells a week for each foot of shelf. No DOM here.
// A product's sales in the store are shared over the places it stands in, by facings: the till doesn't know which place it came from.
import { lookOf } from './plan.js';
import { runsOf, placeRow, wideOf } from './flow.js';
import { fixturesOf, aisleItem } from './fixtures.js';
import { endsOf } from './ends.js';
import { islandsOf, sideNames } from './islands.js';

const FT = 30.48;
export const STEPS = ['#f3cdb8', '#e79f7d', '#db7a57', '#c24c30', '#8a2a2a']; // least to most

// What stands in front of each section on shelf i: [[{ id, n }]]. A product that runs into the next section counts for both, by its width there.
function standing(secs, i, widthOf) {
  const out = secs.map(() => []);
  runsOf(secs).filter(run => secs[run[0]].shelves[i]).forEach(run => {
    const at = placeRow(secs, run, i, widthOf);
    run.forEach(si => secs[si].shelves[i].blocks.forEach((b, k) => {
      const x = at[si].xs[k], w = at[si].ws[k];
      run.forEach(to => { const over = Math.min(x + w, at[to].sec + wideOf(secs[to], secs[to].shelves[i])) - Math.max(x, at[to].sec); if (over > .1) out[to].push({ id: b.id, n: b.f * (b.s || 1) * over / w }); });
    }));
  });
  return out;
}

// Every part of the map that holds products: [{ sel, title, ft, items: [{ id, money, units }], money, units }].
// sel = its shape on the map, saleOf(id) = { money, units } a week in this store.
export function heatOf(st, saleOf, widthOf) {
  const out = [], all = new Map();
  const add = (sel, title, w, blocks) => out.push({ sel, title, ft: w / FT, blocks }), plain = shelves => shelves.flatMap(sh => sh.blocks.map(b => ({ id: b.id, n: b.f * (b.s || 1) })));
  const on = (secs, keep = () => true) => { const rows = Array.from({ length: Math.max(0, ...secs.map(s => s.shelves.length)) }, (_, i) => standing(secs, i, widthOf)); return secs.map((s, si) => rows.flatMap((r, i) => (keep(i, s) ? r[si] : []))); };
  st.aisles.forEach(a => {
    const it = aisleItem(st, a.num), ice = !!it && lookOf(it) === 'freezer' && a.sides.A[0].shelves.length > 1, name = a.name || `Aisle ${a.num}`;
    ['A', 'B'].forEach(q => {
      const l = a.sides[q], low = (i, s) => i === s.shelves.length - 1, wet = on(l, ice ? low : undefined), side = `${name}${a.sides.B.length ? ` · Side ${q}` : ''}`;
      l.forEach((s, i) => add(`[data-aisle="${a.num}"] [data-sec="${q}-${i + 1}"]`, `${side}, Section ${i + 1}`, s.w, wet[i]));
      if (ice && l.length) add(`[data-aisle="${a.num}"] .hit[data-side="${q}"][data-part]`, `${side}, dry on top`, l.reduce((t, s) => t + s.w, 0), on(l, (i, s) => !low(i, s)).flat());
    });
  });
  fixturesOf(st).forEach(f => { const l = f.secs(), at = f.kind === 'cooler' ? l.flatMap(s => on([s])) : on(l); l.forEach((s, i) => add(`[data-go="${f.kind}"]${f.no ? `[data-no="${f.no}"]` : ''} [data-sec="A-${i + 1}"]`, `${f.title}, ${f.kind === 'cooler' ? 'Door' : 'Section'} ${i + 1}`, s.w, at[i])); });
  endsOf(st).filter(e => !(e.rec && e.rec.promo)).forEach(e => { const s = e.rec && e.rec.sides.A[0]; add(`.ecspot[data-end="${e.key}"]`, e.title, s ? s.w : FT, s ? plain(s.shelves) : []); });
  islandsOf(st).filter(x => x.rec).forEach(x => {
    const sides = Object.entries(x.rec.sides), dry = sides.flatMap(([, l]) => l.flatMap(s => s.shelves.filter(sh => sh.dry)));
    sides.forEach(([q, l]) => l.forEach(s => add(`[data-island="${x.id}"][data-side="${q}"]`, `${x.title} · ${sideNames(x.it)[q]}`, s.w, plain(s.shelves.filter(sh => !sh.dry)))));
    if (dry.length) add(`.dryspot[data-island="${x.id}"][data-part]`, `${x.title}, dry on top`, dry.reduce((t, sh) => t + (sh.w || 0), 0), plain(dry));
  });
  out.forEach(z => z.blocks.forEach(b => all.set(b.id, (all.get(b.id) || 0) + b.n)));
  return out.map(({ blocks, ...z }) => {
    const here = new Map();
    blocks.forEach(b => here.set(b.id, (here.get(b.id) || 0) + b.n));
    const items = [...here].map(([id, n]) => { const s = saleOf(id), part = n / all.get(id); return { id, money: s.money * part, units: s.units * part }; });
    return { ...z, items, money: items.reduce((t, x) => t + x.money, 0), units: items.reduce((t, x) => t + x.units, 0) };
  });
}

// Five steps with as many sections in each: the lowest value of steps 2 to 5. GUESS at the rule: a store is compared with itself.
export function cutsOf(values) {
  const v = values.slice().sort((a, b) => a - b);
  return v.length ? [1, 2, 3, 4].map(i => v[Math.min(v.length - 1, Math.ceil(v.length * i / 5))]) : [];
}
export const stepOf = (v, cuts) => cuts.filter(c => v >= c).length;
