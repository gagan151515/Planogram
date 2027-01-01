// Search on the store map: where is a product that is already on a shelf? No DOM here.
import { lookOf } from './plan.js';
import { fixturesOf, aisleItem } from './fixtures.js';
import { endsOf } from './ends.js';
import { islandsOf, sideNames } from './islands.js';
import { idsOn } from './flow.js';
import { plain, wordsOf } from './util.js';

// Every place of every product: [{ id, where, sel }]. where = in the words of the shelf screens, sel = its shape on the map.
// Like placedIn: no promo endcap (it shows the shared design), and nothing that runs past the end of its shelf.
export function spotsOf(st, widthOf) {
  const out = [];
  const add = (secs, place, sel, { sec = 'Section', flow, keep = () => true } = {}) => {
    const on = flow && new Set(idsOn(secs, widthOf));
    secs.forEach((s, si) => s.shelves.forEach((sh, i) => keep(sh, i, s) && new Set(sh.blocks.map(b => b.id)).forEach(id => {
      if (!on || on.has(id)) out.push({ id, where: [place, secs.length > 1 && `${sec} ${si + 1}`, s.shelves.length > 1 && `Shelf ${i + 1}`].filter(Boolean).join(', '), sel });
    })));
  };
  st.aisles.forEach(a => {
    const it = aisleItem(st, a.num), ice = !!it && lookOf(it) === 'freezer' && a.sides.A[0].shelves.length > 1, two = a.sides.B.length > 0; // ice: the dry shelves over a frozen island are their own part of the map
    ['A', 'B'].forEach(q => (ice ? [false, true] : [null]).forEach(dry => add(a.sides[q],
      `Aisle ${a.num}${a.name ? ` ${a.name}` : ''}${two ? ` · Side ${q}` : ''}${dry ? ', dry on top' : ''}`,
      `[data-aisle="${a.num}"] .hit[data-side="${q}"]${dry ? '[data-part]' : ':not([data-part])'}`,
      { flow: true, keep: (sh, i, s) => dry == null || dry === i < s.shelves.length - 1 })));
  });
  fixturesOf(st).forEach(f => {
    const door = f.kind === 'cooler', sel = `[data-go="${f.kind}"]${f.no ? `[data-no="${f.no}"]` : ''} .fx`;
    add(f.secs(), f.title, sel, { sec: door ? 'Door' : 'Section', flow: true });
  });
  endsOf(st).filter(e => e.rec && !e.rec.promo).forEach(e => add(e.rec.sides.A, e.title, `.ecspot[data-end="${e.key}"]`));
  islandsOf(st).filter(x => x.rec).forEach(x => Object.entries(x.rec.sides).forEach(([q, secs]) => [false, true].forEach(dry => add(secs,
    `${x.title} · ${sideNames(x.it)[q]}${dry ? ', dry on top' : ''}`,
    `[data-island="${x.id}"]${dry ? '[data-part]' : `[data-side="${q}"]`}`, { keep: sh => !!sh.dry === dry }))));
  return out;
}

// The rows of the products list (see js/suggest.js) that have every typed word in the PLU, name or category, as the
// search in Products: an exact PLU first, then the words in the name, then the best sellers.
export function findItems(rows, q) {
  const words = wordsOf(q), every = t => words.every(w => t.includes(w)), sales = r => r[5].reduce((a, b) => a + b, 0);
  if (!words.length) return [];
  return rows.filter(r => every(plain(r.slice(0, 4).join(' ')))).map(r => ({ r, k: r[0] === words[0] ? 2 : every(plain(r[1])) ? 1 : 0, s: sales(r) }))
    .sort((a, b) => b.k - a.k || b.s - a.s).map(x => x.r);
}

// The placed products whose name, brand or PLU has every typed word: [{ p, spots }], names that start with the words first.
export function findPlaced(spots, products, q) {
  const words = wordsOf(q), by = new Map();
  if (!words.length) return [];
  spots.forEach(s => { if (products[s.id]) by.set(s.id, [...(by.get(s.id) || []), s]); });
  const first = p => plain(p.name).startsWith(words[0]);
  return [...by].map(([id, l]) => ({ p: products[id], spots: l }))
    .filter(({ p }) => { const t = plain(`${p.name} ${p.brand || ''} ${p.plu || ''}`); return words.every(w => t.includes(w)); })
    .sort((a, b) => first(b.p) - first(a.p) || a.p.name.localeCompare(b.p.name));
}
