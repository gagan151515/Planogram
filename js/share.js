// Shelves by sales: every category gets the share of the shelves that it has of the store's sales.
// Cooler, dry and frozen are worked out apart, each from its own items. No DOM here.
// The plan of a store is st.salesPlan[scope] = { pick, tiles, drinks }. drinks: keys of dry drinks picked for the cooler. pick: ids of the shelves that take part (unitsOf), tiles: the
// category of every shelf in order, only once someone changed one by hand. Without them the sales decide.
import { fixturesOf, aisleItem } from './fixtures.js';
import { endsOf } from './ends.js';
import { islandsOf, STEPS } from './islands.js';
import { lookOf } from './plan.js';
import { fits, scopeOf, HIDE, DRINK_CATS } from './goods.js';

export const SCOPES = { cooler: 'Cooler', dry: 'Dry', frozen: 'Frozen' };
// A cooler or freezer is split by subcategory, dry shelves by main category: there are too many subcategories to give each a shelf.
export const keyOf = (cat, sub, scope) => (scope === 'dry' ? cat : `${cat}|${sub}`);

// [{ key, name, cat, sales, max }], best sellers first, for one store. rows: the products list (js/suggest.js), sales in r[5].
// drinks: keys of drinks that go in a cooler too (DRINK_CATS in js/goods.js).
export function salesOf(rows, store, scope, drinks = []) {
  const m = new Map();
  rows.forEach(r => {
    if (HIDE.test(r[2]) || !(fits({ cat: r[2] }, scope) || drinks.includes(keyOf(r[2], r[3], scope))) || !(r[5][store] > 0)) return;
    const key = keyOf(r[2], r[3], scope), e = m.get(key) || { key, cat: r[2], name: scope === 'dry' ? r[2] : drinks.includes(key) ? DRINK_CATS.find(d => d.key === key).label : r[3] === 'Beverage' ? 'Chilled drinks' : r[3] || r[2], sales: 0 };
    e.sales += r[5][store]; m.set(key, e);
    if (r[3] === 'Eggs' && scope !== 'dry') { e.items = (e.items || 0) + 1; e.max = Math.ceil(e.items / 4); } // eggs get one facing each. GUESS: 4 cartons side by side on a 4 ft shelf
  });
  return [...m.values()].sort((a, b) => b.sales - a.sales);
}

// Share out n shelves. Rounded so they always add up to n: what is left goes to the largest remainders.
// max: the most shelves a category can use. What it can't use goes to the others.
export function shareOut(sales, n, max = []) {
  const at = sales.findIndex((v, i) => v && max[i] != null && v / sales.reduce((a, b) => a + b, 0) * n > max[i]);
  if (at >= 0 && sales.some((v, i) => v && i !== at)) { const r = shareOut(sales.map((v, i) => (i === at ? 0 : v)), n - Math.min(n, max[at]), max); r[at] = Math.min(n, max[at]); return r; }
  const T = sales.reduce((a, b) => a + b, 0);
  if (!T) return sales.map(() => 0);
  const x = sales.map(v => v / T * n), f = x.map(Math.floor);
  x.map((v, i) => [v - f[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, n - f.reduce((a, b) => a + b, 0)).forEach(([, i]) => { f[i]++; });
  return f;
}
// The category of each of n shelves in a row. Categories of one main category stay together (all dairy, then the other chilled items).
export function tilesFor(cats, n) {
  const nums = shareOut(cats.map(c => c.sales), n, cats.map(c => c.max)), mains = [...new Set(cats.map(c => c.cat))];
  return mains.flatMap(m => cats.flatMap((c, i) => (c.cat === m ? Array(nums[i]).fill(c.key) : [])));
}

// Auto-fill: the categories of each of n sections, [[key], [key, key], ...]. One category to a section, more sections for the ones that sell more.
// Categories too small for a section of their own share one. max: the most sections a category can fill.
export function sectionsFor(cats, n) {
  const T = cats.reduce((t, c) => t + c.sales, 0), big = [], small = [];
  cats.slice().sort((a, b) => b.sales - a.sales).forEach(c => (c.sales / T * n >= .75 ? big : small).push(c)); // GUESS: from three quarters of a section on
  let m; // sections for the small ones
  for (;;) {
    m = !big.length ? n : small.length ? Math.max(1, Math.round(small.reduce((t, c) => t + c.sales, 0) / T * n)) : 0;
    if (small.length) m = Math.max(m, n - big.reduce((t, c) => t + (c.max || n), 0)); // the big ones can't fill the rest
    if (big.length <= n - m) break;
    small.unshift(big.pop());
  }
  const nums = shareOut(big.map(c => c.sales), n - m, big.map(c => c.max));
  nums.forEach((v, i) => { if (!v) { nums[nums.indexOf(Math.max(...nums))]--; nums[i] = 1; } }); // each at least one
  const mains = [...new Set(big.map(c => c.cat))];
  const shared = Array.from({ length: Math.min(m, small.length) }, () => ({ keys: [], sales: 0 }));
  small.forEach(c => { const s = shared.reduce((a, b) => (b.sales < a.sales ? b : a)); s.keys.push(c.key); s.sales += c.sales; });
  const out = [...mains.flatMap(x => big.flatMap((c, i) => (c.cat === x ? Array(nums[i]).fill([c.key]) : []))), ...shared.map(s => s.keys)];
  while (out.length && out.length < n) out.push(out.at(-1)); // fewer categories than sections
  return out;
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
  return { units, picked, slots, byHand, tiles: byHand ? p.tiles.map(k => (known.has(k) ? k : '')) : tilesFor(cats, slots.length) };
}
export const countOf = (tiles, key) => tiles.reduce((t, k) => t + (k === key), 0);

export const drinksOf = (st, scope) => (scope === 'cooler' && st.salesPlan && st.salesPlan.cooler && st.salesPlan.cooler.drinks) || [];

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

// The page to open after a fill: the shelves it was started from (from: 'aisle/3/B') if they were filled, or the only
// ones that were. '' when it could be any of several. A unit's id is its address; sections named A1 or B2 add the side.
export function openAfter(units, from = '') {
  if (units.some(u => from === u.id || from.startsWith(u.id + '/'))) return from;
  if (units.length !== 1) return '';
  const side = units[0].secs[0].name[0];
  return units[0].id + (/[A-D]/.test(side) ? '/' + side : '');
}
