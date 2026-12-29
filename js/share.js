// Shelves by sales: every category gets the share of the shelves that it has of the store's sales.
// Cooler, dry and frozen are worked out apart, each from its own items. No DOM here.
// The plan of a store is st.salesPlan[scope] = { pick, tiles }. pick: ids of the shelves that take part (unitsOf), tiles: the
// category of every shelf in order, only once someone changed one by hand. Without them the sales decide.
import { fixturesOf, aisleItem } from './fixtures.js';
import { endsOf } from './ends.js';
import { islandsOf, STEPS } from './islands.js';
import { lookOf } from './plan.js';
import { fits, scopeOf, HIDE } from './goods.js';

export const SCOPES = { cooler: 'Cooler', dry: 'Dry', frozen: 'Frozen' };
// A cooler or freezer is split by subcategory, dry shelves by main category: there are too many subcategories to give each a shelf.
export const keyOf = (cat, sub, scope) => (scope === 'dry' ? cat : `${cat}|${sub}`);

// [{ key, name, cat, sales }], best sellers first, for one store. rows: the products list (js/suggest.js), sales in r[5].
// GUESS: the list holds 8 weeks. Longer sales per store can come in the same rows.
export function salesOf(rows, store, scope) {
  const m = new Map();
  rows.forEach(r => {
    if (HIDE.test(r[2]) || !fits({ cat: r[2] }, scope) || !(r[5][store] > 0)) return;
    const key = keyOf(r[2], r[3], scope), e = m.get(key) || { key, cat: r[2], name: scope === 'dry' ? r[2] : r[3] === 'Beverage' ? 'Chilled drinks' : r[3] || r[2], sales: 0 };
    e.sales += r[5][store]; m.set(key, e);
  });
  return [...m.values()].sort((a, b) => b.sales - a.sales);
}

// Share out n shelves. Rounded so they always add up to n: what is left goes to the largest remainders.
export function shareOut(sales, n) {
  const T = sales.reduce((a, b) => a + b, 0);
  if (!T) return sales.map(() => 0);
  const x = sales.map(v => v / T * n), f = x.map(Math.floor);
  x.map((v, i) => [v - f[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, n - f.reduce((a, b) => a + b, 0)).forEach(([, i]) => { f[i]++; });
  return f;
}
// The category of each of n shelves in a row. Categories of one main category stay together (all dairy, then the other chilled items).
export function tilesFor(cats, n) {
  const nums = shareOut(cats.map(c => c.sales), n), mains = [...new Set(cats.map(c => c.cat))];
  return mains.flatMap(m => cats.flatMap((c, i) => (c.cat === m ? Array(nums[i]).fill(c.key) : [])));
}

// What an aisle is called says what belongs in it ("Pop", "Cookies, pasta"). GUESS: these words, from the names in use now.
const NAMED = {
  Beverage: /\b(pop|drinks?|juice|water|coffee|tea|beverages?)\b/i, 'Snacks Sweet': /\b(cookies?|candy|chocolate|sweets?)\b/i, 'Pasta, Noodles & Grains': /\b(pasta|noodles?|rice|grains?)\b/i,
  'Canned, Dried & Pickled': /\b(tomato(es)?|canned|cans|pickles?|soup|beans?)\b/i, Baking: /\b(flour|baking)\b/i, Breakfast: /\b(pb&j|cereals?|jam|breakfast|granola)\b/i, Condiment: /\b(sauces?|dressings?|condiments?|spices?)\b/i,
  Household: /\b(household|cleaning)\b/i, 'Baked Goods': /\b(bread|bakery|buns?)\b/i, 'Snacks Plain & Salty': /\b(nuts?|chips|crackers?)\b/i, 'Oil, Vinegar & Cooking Wine': /\b(oils?|vinegar)\b/i, Pet: /\bpets?\b/i,
  'Chilled Dairy|Cheese': /\bcheese\b/i,
};
// Same numbers as tilesFor, but an aisle first gets the categories in its name, evenly. What is left fills the rest in order.
// spots: [[title, number of shelves]]
export function tilesNamed(cats, spots) {
  const left = tilesFor(cats, spots.reduce((t, s) => t + s[1], 0)), take = (key, n) => { const i = left.indexOf(key); return i < 0 ? [] : left.splice(i, Math.min(n, countOf(left, key))); };
  const named = spots.map(([title, n]) => {
    const out = [], hits = cats.filter(c => NAMED[c.key] && NAMED[c.key].test(title));
    hits.forEach((c, i) => out.push(...take(c.key, Math.ceil((n - out.length) / (hits.length - i)))));
    return out;
  });
  return spots.flatMap(([, n], i) => [...named[i], ...left.splice(0, n - named[i].length)]);
}

// The shelves of a store that hold cooler, dry or frozen items: [{ id, title, on, lies, secs: [{ name, w, src, shelves }] }].
// shelves are the store's own, src the section they are in. on: takes part unless someone picks otherwise. lies: items lie flat in a freezer.
export function unitsOf(st, scope) {
  const out = [], add = (id, title, secs, more = {}) => { if (secs.length) out.push({ id, title, on: true, ...more, secs }); };
  const sec = (s, name, shelves = s.shelves) => ({ name, w: s.w, src: s, shelves });
  st.aisles.forEach(a => {
    const it = aisleItem(st, a.num), ice = !!it && lookOf(it) === 'freezer', title = a.name || `Aisle ${a.num}`;
    const all = f => ['A', 'B'].flatMap(q => a.sides[q].map((s, i) => sec(s, q + (i + 1), f ? f(s.shelves) : s.shelves))).filter(s => s.shelves.length);
    if (ice) {
      if (scope === 'frozen') add(`aisle/${a.num}`, title, all(l => l.slice(-1)), { lies: true });
      if (scope === 'dry') add(`aisle/${a.num}`, `${title}, dry on top`, all(l => l.slice(0, -1)));
    } else if (scopeOf({ kind: 'aisle', name: a.name || '', look: it && it.look || '', goods: it && it.goods || a.goods }) === scope) add(`aisle/${a.num}`, title, all());
  });
  fixturesOf(st).forEach(f => {
    const goods = f.it && f.it.goods || f.kind === 'multideck' && st.multideck.goods;
    const of = zones => scopeOf({ kind: f.kind, name: f.title, zones, goods });
    // GUESS: a counter, a deli or a meat case doesn't sell what is on the products list, so it is off until someone picks it
    add(f.path, f.title, f.secs().map((s, i) => sec(s, String(i + 1))).filter(s => of(f.kind === 'cooler' ? [s.src.zone] : []) === scope), { on: f.look !== 'counter' && !/\b(deli|meat)\b/i.test(f.title), lies: f.look === 'counter' });
  });
  islandsOf(st).forEach(x => {
    const mine = Object.entries(x.make().sides).flatMap(([q, l]) => l.map(s => sec(s, q, s.shelves.filter(sh => (sh.dry ? 'dry' : STEPS[x.look].takes) === scope)))).filter(s => s.shelves.length);
    add(`island/${x.id}`, x.title + (scope === 'dry' && STEPS[x.look].takes !== 'dry' ? ', dry on top' : ''), mine);
  });
  endsOf(st).forEach(e => { if (e.ice && scope === 'frozen' || e.cold && scope === 'cooler') add(`end/${e.key}`, e.title, [sec(e.make().sides.A[0], '1')], { on: !!e.ice, lies: !!e.ice }); });
  return out;
}

// The plan of a store as it stands: which shelves take part and the category of each ('' = nothing).
export function planOf(st, scope, cats) {
  const p = st.salesPlan && st.salesPlan[scope] || {}, units = unitsOf(st, scope), picked = units.filter(u => (p.pick ? p.pick.includes(u.id) : u.on));
  const slots = picked.flatMap(u => u.secs.flatMap(s => s.shelves.map(sh => ({ u, s, sh })))), known = new Set(cats.map(c => c.key));
  const byHand = !!p.tiles && p.tiles.length === slots.length; // the layout got other shelves since: the sales decide again
  return { units, picked, slots, byHand, tiles: byHand ? p.tiles.map(k => (known.has(k) ? k : '')) : tilesNamed(cats, picked.map(u => [u.title, u.secs.reduce((t, s) => t + s.shelves.length, 0)])) };
}
export const countOf = (tiles, key) => tiles.reduce((t, k) => t + (k === key), 0);

// One shelf more for a category: an empty one if there is any, else one of the category that is furthest over its share.
// The one closest to its other shelves changes. Returns the new tiles, or null when there is nothing to take.
export function oneMore(tiles, cats, key) {
  const T = cats.reduce((t, c) => t + c.sales, 0) || 1, over = c => countOf(tiles, c.key) - c.sales / T * tiles.length;
  const from = tiles.includes('') ? '' : (cats.filter(c => c.key !== key && tiles.includes(c.key)).sort((a, b) => over(b) - over(a) || b.sales - a.sales)[0] || {}).key;
  if (from == null) return null;
  const mine = tiles.flatMap((k, i) => (k === key ? [i] : [])), far = i => (mine.length ? Math.min(...mine.map(j => Math.abs(i - j))) : 0);
  const at = tiles.flatMap((k, i) => (k === from ? [i] : [])).reduce((b, i) => (far(i) < far(b) ? i : b));
  return tiles.map((k, i) => (i === at ? key : k));
}
// One shelf less: the last one of the category becomes empty.
export const oneLess = (tiles, key) => tiles.map((k, i) => (i === tiles.lastIndexOf(key) ? '' : k));
